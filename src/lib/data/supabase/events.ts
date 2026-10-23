import type { DataAPI } from "../api";
import type { OpportunityStatus, SchoolDate } from "../../types";
import { daysBetweenSchoolDates, expandSchedule, schoolDateOf, schoolWallClockToInstant, shiftDateBy, shiftTemplateSchema } from "../../opportunities";
import { OpportunityRow, OpportunityEventRow, OpportunitySeriesRow, oppFromRow, eventFromRow } from "./rows";
import { client, logAudit, fetchOpportunityRow, VISIBLE_SHIFT_STATUSES, bulkActiveCounts, attachCounts, shiftInsert, templateOfRow, loadPlans } from "./helpers";
import { generateShiftDay } from "../core/shift-day";
import { callRpc } from "./rpc";

export const eventsDb: Pick<
  DataAPI,
  "listEventPlans" | "getEventsByIds" | "getEventPlan" | "getEventPlanForOpportunity" | "getPublicOpportunityDetail" | "createEventPlan" | "createShiftDay" | "copyEvent"
> = {
  async createShiftDay({ event, template, day, status, actor, eligibleGrades }) {
    const slots = generateShiftDay(day);
    const validated = shiftTemplateSchema.parse(template);
    const sb = client();
    const eventId = await callRpc<string>(sb.rpc("create_shift_day", {
      p_event: { name: event.name, welcome_message: event.welcomeMessage, category: event.category, default_location: event.defaultLocation, color: event.color, requires_slip: event.requiresSlip ?? false, status },
      p_template: { title: validated.title, description: validated.description, location: validated.location, hours_value: validated.hoursValue, bonus_hours: validated.bonusHours },
      p_slots: slots.map((slot) => ({ start_time: slot.startTime, duration_minutes: slot.durationMinutes, capacity: slot.capacity, starts_at: slot.startsAt, ends_at: slot.endsAt, date: slot.date, hours_value: slot.durationMinutes / 60 })),
      p_actor: actor,
      p_eligible_grades: eligibleGrades ?? null,
    }), "create_shift_day");
    const plans = await loadPlans(sb, { eventIds: [eventId], includeHidden: true });
    if (!plans[0]) throw new Error("event plan not found after shift day creation");
    return plans[0];
  },
  async listEventPlans(opts) {
    return loadPlans(client(), { includeHidden: opts?.includeHidden });
  },

  // ONE `in (...)` select over opportunity_events, constant in the number of
  // ids. Callers that need an event's name beside a shift they already have
  // would otherwise pay for a full listEventPlans() — every event, every
  // series, every shift, plus a bulk signup count — to read one string.
  async getEventsByIds(ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    if (unique.length === 0) return [];
    const { data, error } = await client()
      .from("opportunity_events").select("*").in("id", unique);
    if (error) throw new Error(`opportunity_events select failed: ${error.message}`);
    return ((data ?? []) as OpportunityEventRow[]).map(eventFromRow);
  },

  async getEventPlan(eventId) {
    const plans = await loadPlans(client(), { eventIds: [eventId], includeHidden: true });
    return plans[0] ?? null;
  },

  async getEventPlanForOpportunity(opportunityId) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, opportunityId);
    if (!row) return null;
    const plans = await loadPlans(sb, { eventIds: [row.event_id ?? row.id], includeHidden: true });
    return plans[0] ?? null;
  },

  async getPublicOpportunityDetail(opportunityId) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, opportunityId);
    if (!row) return null;

    // The occurrence page needs only public sibling shifts, never planner
    // series or hidden shifts. Counts stay bulked into one request.
    const eventId = row.event_id ?? row.id;
    const { data, error } = await sb.from("opportunities").select("*")
      .eq("event_id", eventId).in("status", VISIBLE_SHIFT_STATUSES).is("archived_at", null)
      .order("starts_at", { ascending: true });
    if (error) throw new Error(`opportunities select failed: ${error.message}`);
    const shiftRows = (data ?? []) as OpportunityRow[];
    const counts = await bulkActiveCounts(sb, shiftRows.map((shift) => shift.id));
    const siblings = shiftRows.map((shift) => attachCounts(oppFromRow(shift), counts.get(shift.id) ?? 0));
    const opportunity = siblings.find((shift) => shift.id === opportunityId);
    if (!opportunity) return null;

    if (siblings.length < 2) return { opportunity, event: null, siblings };
    const { data: eventData, error: eventError } = await sb.from("opportunity_events").select("*")
      .eq("id", eventId).maybeSingle();
    if (eventError) throw new Error(`opportunity_events select failed: ${eventError.message}`);
    return { opportunity, event: eventData ? eventFromRow(eventData as OpportunityEventRow) : null, siblings };
  },

  /**
   * Atomicity, stated honestly: this is an ORDERED INSERT WITH COMPENSATION,
   * not a transaction. The Supabase JS client speaks PostgREST, which has no
   * multi-statement transaction, so the only real transaction available would
   * be a `plpgsql` function called through `rpc` — and adding one means a new
   * migration, which this wave may not write. See the report: a follow-up
   * migration adding `create_event_plan(...)` is recommended, and this method
   * should become a one-line `sb.rpc(...)` when it lands.
   *
   * What is guaranteed today:
   *   - The schedule is expanded and validated BEFORE the first write, so the
   *     common failure (a bad recurrence rule) never touches the database.
   *   - Every occurrence is ONE `insert` of an array. PostgREST runs that as a
   *     single statement in its own implicit transaction, so a student can
   *     never see half a series: either all the dates exist or none do.
   *   - Any failure after the event row exists deletes that event, which
   *     cascades to opportunity_series and opportunities per 0013's foreign
   *     keys, so no orphan survives a normal error.
   *
   * The failure window: between the event insert succeeding and the shift
   * insert finishing (one to two round trips), a concurrent reader can see an
   * event with no shifts. If the process dies in that window — or the
   * compensating delete itself fails — a childless, shiftless event row is
   * left behind. It has no shifts, so nobody can sign up for anything, and the
   * planner shows an empty event to delete. That is the whole blast radius,
   * and it is why the ordering is event -> series -> shifts and never the
   * reverse.
   */
  async createEventPlan({ event, series, shifts, status, publishAt, imageUrl, actor }) {
    const sb = client();

    // Expanded first, on purpose — see the doc comment above. expandSchedule
    // runs the payload through opportunityScheduleSchema, so an over-long or
    // malformed rule throws a ZodError with nothing written, and the dates it
    // returns are exactly the ones the planner preview drew.
    const occurrences = series?.schedule ? expandSchedule(series.schedule, series.template) : [];

    const { data: evData, error: evErr } = await sb.from("opportunity_events").insert({
      name: event.name, welcome_message: event.welcomeMessage, category: event.category ?? "",
      default_location: event.defaultLocation || "Room 803", color: event.color,
      created_by: event.createdBy || actor, requires_slip: event.requiresSlip ?? false,
    }).select().single();
    if (evErr) throw new Error(`opportunity_events insert failed: ${evErr.message}`);
    const eventRow = evData as OpportunityEventRow;

    try {
      let seriesId: string | null = null;
      if (series?.schedule) {
        const t = series.template;
        const { data: serData, error: serErr } = await sb.from("opportunity_series").insert({
          event_id: eventRow.id, title: t.title, description: t.description, location: t.location,
          start_time: t.startTime, duration_minutes: t.durationMinutes, capacity: t.capacity,
          hours_value: t.hoursValue, bonus_hours: t.bonusHours, schedule: series.schedule,
          created_by: actor,
        }).select().single();
        if (serErr) throw new Error(`opportunity_series insert failed: ${serErr.message}`);
        seriesId = (serData as OpportunitySeriesRow).id;
      }

      const common = {
        eventId: eventRow.id, status, publishAt: publishAt ?? null, imageUrl: imageUrl ?? null,
        color: event.color, category: event.category ?? "", createdBy: actor,
      };
      const rows = [
        ...occurrences.map((o) => shiftInsert({
          ...common, seriesId, template: series!.template, startsAt: o.startsAt, endsAt: o.endsAt,
        })),
        // Explicit shifts are IN ADDITION to the expanded ones and are never
        // attached to the series: they were not generated by the rule, so a
        // later "change all occurrences" must not silently claim them.
        ...(shifts ?? []).map((s) => shiftInsert({
          ...common, seriesId: null, template: s.template, startsAt: s.startsAt, endsAt: s.endsAt,
        })),
      ];
      // One statement for every date. A 40-date series is one insert, not 40.
      if (rows.length > 0) {
        const { error: shiftErr } = await sb.from("opportunities").insert(rows);
        if (shiftErr) throw new Error(`opportunities bulk insert failed: ${shiftErr.message}`);
      }
    } catch (err) {
      // Compensation. `on delete cascade` from opportunity_events carries the
      // series and the shifts (and signups already cascade from shifts), so
      // one delete undoes everything this method wrote.
      await sb.from("opportunity_events").delete().eq("id", eventRow.id);
      throw err;
    }

    await logAudit(sb, actor, "event.create", "event", eventRow.id,
      `Created event "${event.name}" with ${occurrences.length + (shifts?.length ?? 0)} shift(s)` +
      `${series?.schedule ? ` from a ${series.schedule.kind} schedule` : ""}`);

    const plans = await loadPlans(sb, { eventIds: [eventRow.id], includeHidden: true });
    if (!plans[0]) throw new Error("event plan vanished immediately after creation");
    return plans[0];
  },

  async copyEvent({ eventId, firstDate, name, status, actor }) {
    const sb = client();
    const [evRes, serRes, shiftRes] = await Promise.all([
      sb.from("opportunity_events").select("*").eq("id", eventId).maybeSingle(),
      sb.from("opportunity_series").select("*").eq("event_id", eventId)
        .order("created_at", { ascending: true }),
      sb.from("opportunities").select("*").eq("event_id", eventId)
        .order("starts_at", { ascending: true }),
    ]);
    if (evRes.error) throw new Error(`opportunity_events select failed: ${evRes.error.message}`);
    if (serRes.error) throw new Error(`opportunity_series select failed: ${serRes.error.message}`);
    if (shiftRes.error) throw new Error(`opportunities select failed: ${shiftRes.error.message}`);
    const sourceEvent = evRes.data as OpportunityEventRow | null;
    if (!sourceEvent) throw new Error("event not found");
    const sourceShifts = (shiftRes.data ?? []) as OpportunityRow[];
    const sourceSeries = (serRes.data ?? []) as OpportunitySeriesRow[];

    // ONE delta for the whole event, measured from its earliest date, so a
    // three-day event stays three days long instead of collapsing onto one.
    const delta = sourceShifts.length > 0
      ? daysBetweenSchoolDates(schoolDateOf(sourceShifts[0].starts_at), firstDate)
      : 0;
    const copyStatus: OpportunityStatus = status ?? "draft";

    const { data: newEvData, error: newEvErr } = await sb.from("opportunity_events").insert({
      name: name ?? `${sourceEvent.name} (copy)`,
      welcome_message: sourceEvent.welcome_message, category: sourceEvent.category ?? "",
      default_location: sourceEvent.default_location, color: sourceEvent.color, created_by: actor,
      requires_slip: sourceEvent.requires_slip ?? false,
    }).select().single();
    if (newEvErr) throw new Error(`opportunity_events insert failed: ${newEvErr.message}`);
    const newEvent = newEvData as OpportunityEventRow;

    try {
      // The copy's repeat rules become explicit `dates` schedules holding the
      // SHIFTED dates the source actually produced. Shifting "the 2nd Tuesday
      // of every month" by 9 days has no correct answer — shifting the dates
      // it landed on does — and this keeps the copied occurrences editable as
      // a series instead of silently degrading them to one-offs. Ids are
      // minted client-side so old-series -> new-series stays a pure in-memory
      // mapping rather than depending on insert-return ordering.
      const datesBySeries = new Map<string, SchoolDate[]>();
      for (const r of sourceShifts) {
        if (!r.series_id) continue;
        const list = datesBySeries.get(r.series_id) ?? [];
        list.push(shiftDateBy(schoolDateOf(r.starts_at), delta));
        datesBySeries.set(r.series_id, list);
      }
      const seriesIdMap = new Map<string, string>();
      const seriesRows: Record<string, unknown>[] = [];
      for (const s of sourceSeries) {
        const dates = [...new Set(datesBySeries.get(s.id) ?? [])].sort();
        // A `dates` schedule must be non-empty (0013's shape check). A series
        // that produced nothing has nothing to copy.
        if (dates.length === 0) continue;
        const newId = crypto.randomUUID();
        seriesIdMap.set(s.id, newId);
        seriesRows.push({
          id: newId, event_id: newEvent.id, title: s.title, description: s.description,
          location: s.location, start_time: s.start_time, duration_minutes: s.duration_minutes,
          capacity: s.capacity, hours_value: s.hours_value, bonus_hours: s.bonus_hours,
          schedule: { kind: "dates", dates }, created_by: actor,
        });
      }
      if (seriesRows.length > 0) {
        const { error } = await sb.from("opportunity_series").insert(seriesRows);
        if (error) throw new Error(`opportunity_series bulk insert failed: ${error.message}`);
      }

      // Structure only. Nothing about signups, attendance or hours is read
      // here, let alone written — a copy starts with an empty roster by
      // construction, not by remembering to clear one.
      const shiftRows = sourceShifts.map((r) => {
        const template = templateOfRow(r);
        const date = shiftDateBy(schoolDateOf(r.starts_at), delta);
        const startsAt = schoolWallClockToInstant(date, template.startTime);
        return shiftInsert({
          eventId: newEvent.id,
          seriesId: r.series_id ? seriesIdMap.get(r.series_id) ?? null : null,
          template,
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + template.durationMinutes * 60_000).toISOString(),
          status: copyStatus,
          publishAt: copyStatus === "scheduled" ? r.publish_at : null,
          imageUrl: r.image_url, color: r.color, category: r.category ?? "", createdBy: actor,
        });
      });
      if (shiftRows.length > 0) {
        const { error } = await sb.from("opportunities").insert(shiftRows);
        if (error) throw new Error(`opportunities bulk insert failed: ${error.message}`);
      }
    } catch (err) {
      await sb.from("opportunity_events").delete().eq("id", newEvent.id);
      throw err;
    }

    await logAudit(sb, actor, "event.copy", "event", newEvent.id,
      `Copied "${sourceEvent.name}" to ${firstDate} (${sourceShifts.length} shift(s), ` +
      `${delta >= 0 ? "+" : ""}${delta} day(s), status ${copyStatus}, no signups carried over)`);

    const plans = await loadPlans(sb, { eventIds: [newEvent.id], includeHidden: true });
    if (!plans[0]) throw new Error("event plan vanished immediately after copy");
    return plans[0];
  },

};
