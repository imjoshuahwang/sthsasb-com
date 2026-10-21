import type { DataAPI } from "../api";
import type { OpportunitySchedule, SchoolDate, ShiftTemplate } from "../../types";
import { expandSchedule, schoolDateOf, schoolWallClockToInstant } from "../../opportunities";
import { OpportunityRow, OpportunityEventRow, OpportunitySeriesRow, eventFromRow, seriesFromRow } from "./rows";
import { client, logAudit, fetchOpportunityRow, bulkActiveCounts, shiftInsert, templateOfRow, loadPlans } from "./helpers";

export const seriesDb: Pick<
  DataAPI,
  "updateSeries" | "updateEvent" | "deleteEvent" | "listSeries"
> = {
  async updateSeries({ seriesId, opportunityId, scope, template, schedule, actor }) {
    // Same rule and message as the mock.
    if (scope === "occurrence" && schedule) {
      throw new Error('A schedule change only means something at "future" or "series" scope.');
    }
    const sb = client();
    const [serRes, pivot] = await Promise.all([
      sb.from("opportunity_series").select("*").eq("id", seriesId).maybeSingle(),
      fetchOpportunityRow(sb, opportunityId),
    ]);
    if (serRes.error) throw new Error(`opportunity_series select failed: ${serRes.error.message}`);
    const seriesRow = serRes.data as OpportunitySeriesRow | null;
    if (!seriesRow) throw new Error("series not found");
    if (!pivot) throw new Error("opportunity not found");
    const series = seriesFromRow(seriesRow);
    // The pivot has to actually belong to this series' event. Without this,
    // a mismatched (seriesId, opportunityId) pair is accepted and the edit
    // proceeds using a STRANGER'S occurrence as the presentation source and
    // the split point — stamping one event's colour, status and publish time
    // across another event's shifts. mock.ts:736 already rejects it, so the
    // same call was failing loudly in dev and succeeding destructively in
    // production. Same message as the mock so both backends read alike.
    if (pivot.event_id && pivot.event_id !== series.eventId) {
      throw new Error("That shift does not belong to this event.");
    }
    const pivotDate = schoolDateOf(pivot.starts_at);
    // Presentation is inherited from the occurrence being edited rather than
    // re-fetched from the event — one fewer round trip, and identical values.
    const presentation = {
      color: pivot.color, category: pivot.category ?? "",
      imageUrl: pivot.image_url, status: pivot.status, publishAt: pivot.publish_at,
    };

    // --- "occurrence": one date becomes a deliberate exception -------------
    if (scope === "occurrence") {
      const merged: ShiftTemplate = { ...templateOfRow(pivot), ...template };
      const startsAt = schoolWallClockToInstant(pivotDate, merged.startTime);
      const { error } = await sb.from("opportunities").update({
        title: merged.title, description: merged.description, location: merged.location,
        capacity: merged.capacity, hours_value: merged.hoursValue, bonus_hours: merged.bonusHours,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + merged.durationMinutes * 60_000).toISOString(),
        // Detached: a later "change all occurrences" must not undo a
        // deliberate exception, and the only way to guarantee that is for the
        // row to stop being a member of the series.
        series_id: null,
      }).eq("id", opportunityId);
      if (error) throw new Error(`opportunities update failed: ${error.message}`);
      await logAudit(sb, actor, "series.update", "opportunity", opportunityId,
        `Edited only the ${pivotDate} occurrence of "${series.template.title}" — detached from the series`);
      const plans = await loadPlans(sb, { eventIds: [series.eventId], includeHidden: true });
      if (!plans[0]) throw new Error("event plan not found after series edit");
      return plans[0];
    }

    // --- "future" / "series": one query for every occurrence of the rule ---
    const { data: memberData, error: memberErr } = await sb
      .from("opportunities").select("*").eq("series_id", seriesId)
      .order("starts_at", { ascending: true });
    if (memberErr) throw new Error(`opportunities select failed: ${memberErr.message}`);
    const members = (memberData ?? []) as OpportunityRow[];
    const isFuture = scope === "future";
    const pivotTime = new Date(pivot.starts_at).getTime();
    const targets = isFuture
      ? members.filter((r) => new Date(r.starts_at).getTime() >= pivotTime)
      : members;
    const earlier = isFuture ? members.filter((r) => new Date(r.starts_at).getTime() < pivotTime) : [];

    const mergedTemplate: ShiftTemplate = { ...series.template, ...template };
    // At "future" scope a new rule may only claim dates from the pivot onward;
    // otherwise a "this and future" edit would resurrect past dates.
    const rawDates = schedule
      ? expandSchedule(schedule, mergedTemplate).filter((o) => !isFuture || o.date >= pivotDate)
      : null;

    // The series row the targets end up on. "future" SPLITS: a new series
    // carries the new template forward and the earlier occurrences keep the
    // old one, which is the only way both halves stay independently editable.
    let targetSeriesId = seriesId;
    if (isFuture) {
      const forwardSchedule: OpportunitySchedule = schedule
        ?? { kind: "dates", dates: targets.map((r) => schoolDateOf(r.starts_at)) };
      const { data: newSer, error: newSerErr } = await sb.from("opportunity_series").insert({
        event_id: series.eventId, title: mergedTemplate.title,
        description: mergedTemplate.description, location: mergedTemplate.location,
        start_time: mergedTemplate.startTime, duration_minutes: mergedTemplate.durationMinutes,
        capacity: mergedTemplate.capacity, hours_value: mergedTemplate.hoursValue,
        bonus_hours: mergedTemplate.bonusHours,
        // A `dates` schedule must be non-empty; fall back to the pivot's own
        // date so a split whose forward half is empty still stores a legal rule.
        schedule: forwardSchedule.kind === "dates" && forwardSchedule.dates.length === 0
          ? { kind: "dates", dates: [pivotDate] }
          : forwardSchedule,
        created_by: actor,
      }).select().single();
      if (newSerErr) throw new Error(`opportunity_series insert failed: ${newSerErr.message}`);
      targetSeriesId = (newSer as OpportunitySeriesRow).id;

      // The old rule keeps only the dates it still owns. Rewriting it as an
      // explicit `dates` list is well-defined for all four schedule kinds,
      // unlike trying to truncate a monthly-by-weekday rule in place.
      if (earlier.length > 0) {
        const { error } = await sb.from("opportunity_series")
          .update({ schedule: { kind: "dates", dates: earlier.map((r) => schoolDateOf(r.starts_at)) } })
          .eq("id", seriesId);
        if (error) throw new Error(`opportunity_series update failed: ${error.message}`);
      } else {
        // Nothing earlier survives, so the old rule describes nothing. Its FK
        // is `on delete set null`, and it has no remaining occurrences anyway.
        const { error } = await sb.from("opportunity_series").delete().eq("id", seriesId);
        if (error) throw new Error(`opportunity_series delete failed: ${error.message}`);
      }
    } else {
      const { error } = await sb.from("opportunity_series").update({
        title: mergedTemplate.title, description: mergedTemplate.description,
        location: mergedTemplate.location, start_time: mergedTemplate.startTime,
        duration_minutes: mergedTemplate.durationMinutes, capacity: mergedTemplate.capacity,
        hours_value: mergedTemplate.hoursValue, bonus_hours: mergedTemplate.bonusHours,
        ...(schedule ? { schedule } : {}),
      }).eq("id", seriesId);
      if (error) throw new Error(`opportunity_series update failed: ${error.message}`);
    }

    const shiftCommon = {
      eventId: series.eventId, seriesId: targetSeriesId, template: mergedTemplate,
      status: presentation.status, publishAt: presentation.publishAt,
      imageUrl: presentation.imageUrl, color: presentation.color,
      category: presentation.category, createdBy: actor,
    };
    const stamp = (date: SchoolDate, id?: string) => {
      const startsAt = schoolWallClockToInstant(date, mergedTemplate.startTime);
      const row = shiftInsert({
        ...shiftCommon, startsAt: startsAt.toISOString(),
        endsAt: new Date(startsAt.getTime() + mergedTemplate.durationMinutes * 60_000).toISOString(),
      });
      return id ? { ...row, id } : row;
    };

    const kept: SchoolDate[] = [];
    const cancelled: string[] = [];
    let addedCount = 0;
    let deletedCount = 0;

    if (!rawDates) {
      // Template-only edit: every target keeps its own date and is re-stamped
      // in ONE upsert, whatever the occurrence count.
      if (targets.length > 0) {
        const rows = targets.map((r) => stamp(schoolDateOf(r.starts_at), r.id));
        const { error } = await sb.from("opportunities").upsert(rows);
        if (error) throw new Error(`opportunities upsert failed: ${error.message}`);
        kept.push(...targets.map((r) => schoolDateOf(r.starts_at)));
      }
    } else {
      const wanted = new Set(rawDates.map((o) => o.date));
      const byDate = new Map<SchoolDate, OpportunityRow>();
      for (const r of targets) byDate.set(schoolDateOf(r.starts_at), r);

      const survivors = targets.filter((r) => wanted.has(schoolDateOf(r.starts_at)));
      const doomed = targets.filter((r) => !wanted.has(schoolDateOf(r.starts_at)));
      // One `in (...)` for the whole removal set — a roster check must never
      // be one query per date.
      const doomedCounts = await bulkActiveCounts(sb, doomed.map((r) => r.id));
      const droppable = doomed.filter((r) => (doomedCounts.get(r.id) ?? 0) === 0);
      const staffed = doomed.filter((r) => (doomedCounts.get(r.id) ?? 0) > 0);

      if (survivors.length > 0) {
        const rows = survivors.map((r) => stamp(schoolDateOf(r.starts_at), r.id));
        const { error } = await sb.from("opportunities").upsert(rows);
        if (error) throw new Error(`opportunities upsert failed: ${error.message}`);
        kept.push(...survivors.map((r) => schoolDateOf(r.starts_at)));
      }
      const newDates = [...wanted].filter((d) => !byDate.has(d)).sort();
      if (newDates.length > 0) {
        const { error } = await sb.from("opportunities").insert(newDates.map((d) => stamp(d)));
        if (error) throw new Error(`opportunities bulk insert failed: ${error.message}`);
        addedCount = newDates.length;
      }
      if (droppable.length > 0) {
        const { error } = await sb.from("opportunities").delete()
          .in("id", droppable.map((r) => r.id));
        if (error) throw new Error(`opportunities delete failed: ${error.message}`);
        deletedCount = droppable.length;
      }
      if (staffed.length > 0) {
        // Cancel-and-report, never a silent drop: a date with a live roster is
        // closed (visible, no new signups, the roster and any earned hours
        // intact) and named in the audit trail, so an adult can tell those
        // students in person instead of the shift disappearing under them.
        // series_id is cleared as well as the status, and that detach is the
        // load-bearing half. A cancelled date that stays attached to the rule
        // is still picked up as a target by the NEXT "all occurrences" edit,
        // which re-stamps every target with the pivot's presentation — status
        // included. That would silently REOPEN a date an adult had already
        // cancelled, with its original roster still attached to it. Detaching
        // makes the cancellation permanent: the shift keeps its event_id so it
        // still appears in the plan and its roster and earned hours survive,
        // but no later edit of the rule can claim it back.
        //
        // mock.ts does the same thing at the equivalent point (`o.status =
        // "closed"; o.seriesId = null;`). These two must not drift: each
        // backend is self-consistent on its own, so a divergence here is
        // invisible to every test that exercises only one of them.
        const { error } = await sb.from("opportunities")
          .update({ status: "closed", series_id: null }).in("id", staffed.map((r) => r.id));
        if (error) throw new Error(`opportunities update failed: ${error.message}`);
        cancelled.push(...staffed.map((r) => schoolDateOf(r.starts_at)));
      }
    }

    await logAudit(sb, actor, "series.update", "series", targetSeriesId,
      `Edited "${mergedTemplate.title}" at ${scope} scope: ${kept.length} updated` +
      `${addedCount ? `, ${addedCount} added` : ""}${deletedCount ? `, ${deletedCount} removed` : ""}` +
      `${cancelled.length ? `, ${cancelled.length} kept as CLOSED because students had already signed up (${cancelled.sort().join(", ")})` : ""}`);

    const plans = await loadPlans(sb, { eventIds: [series.eventId], includeHidden: true });
    if (!plans[0]) throw new Error("event plan not found after series edit");
    return plans[0];
  },

  async updateEvent(eventId, patch, actor) {
    const sb = client();
    const dbPatch: Record<string, unknown> = {};
    if ("name" in patch) dbPatch.name = patch.name;
    if ("welcomeMessage" in patch) dbPatch.welcome_message = patch.welcomeMessage;
    if ("category" in patch) dbPatch.category = patch.category;
    if ("defaultLocation" in patch) dbPatch.default_location = patch.defaultLocation;
    if ("color" in patch) dbPatch.color = patch.color;

    const { data, error } = await sb.from("opportunity_events")
      .update(dbPatch).eq("id", eventId).select().maybeSingle();
    if (error) throw new Error(`opportunity_events update failed: ${error.message}`);
    if (!data) throw new Error("event not found");
    const after = eventFromRow(data as OpportunityEventRow);
    await logAudit(sb, actor, "event.update", "event", eventId,
      `Edited event "${after.name}": ${Object.keys(patch).join(", ") || "no-op"}`);
    return after;
  },

  async deleteEvent(eventId, actor) {
    const sb = client();
    const { data, error: readErr } = await sb.from("opportunity_events")
      .select("name").eq("id", eventId).maybeSingle();
    if (readErr) throw new Error(`opportunity_events select failed: ${readErr.message}`);
    if (!data) return;
    // 0013's cascades do the rest: event -> series and shifts, shifts ->
    // signups (0001). hours_entries.opportunity_id is `on delete set null`, so
    // hours already earned survive as unattached credit, exactly as
    // deleteOpportunity already behaves.
    const { error } = await sb.from("opportunity_events").delete().eq("id", eventId);
    if (error) throw new Error(`opportunity_events delete failed: ${error.message}`);
    await logAudit(sb, actor, "event.delete", "event", eventId,
      `Deleted event "${(data as { name: string }).name}" and every shift under it`);
  },

  async listSeries(eventId) {
    const sb = client();
    const { data, error } = await sb.from("opportunity_series").select("*")
      .eq("event_id", eventId).order("created_at", { ascending: true });
    if (error) throw new Error(`opportunity_series select failed: ${error.message}`);
    return ((data ?? []) as OpportunitySeriesRow[]).map(seriesFromRow);
  },

};
