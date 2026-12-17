import { validateShiftDetails } from "../core/shift-details";
import type { DataAPI } from "../api";
import type { OpportunitySchedule, SchoolDate, ShiftTemplate } from "../../types";
import { expandSchedule, schoolDateOf, schoolWallClockToInstant } from "../../opportunities";
import { OpportunityRow, OpportunityEventRow, OpportunitySeriesRow, eventFromRow, seriesFromRow } from "./rows";
import { opportunityWrite, writeFailure, rpcFailure, callRpc, client, logAudit, fetchOpportunityRow, shiftInsert, templateOfRow, loadPlans } from "./helpers";

export const seriesDb: Pick<
  DataAPI,
  "updateSeries" | "updateEvent" | "deleteEvent" | "archiveEvent" | "listSeries"
> = {
  async updateSeries({ seriesId, opportunityId, scope, template, schedule, actor }) {
    validateShiftDetails(template?.details);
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
      const { error } = await sb.from("opportunities").update(opportunityWrite({
        title: merged.title, description: merged.description, details: merged.details ?? "", location: merged.location,
        capacity: merged.capacity, hours_value: merged.hoursValue, bonus_hours: merged.bonusHours,
        starts_at: startsAt.toISOString(),
        ends_at: new Date(startsAt.getTime() + merged.durationMinutes * 60_000).toISOString(),
        // Detached: a later "change all occurrences" must not undo a
        // deliberate exception, and the only way to guarantee that is for the
        // row to stop being a member of the series.
        series_id: null,
      })).eq("id", opportunityId);
      if (error) throw writeFailure("opportunities update", error);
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

    const forwardSchedule: OpportunitySchedule = schedule
      ?? (isFuture ? { kind: "dates", dates: targets.map((r) => schoolDateOf(r.starts_at)) } : series.schedule);
    const shiftCommon = {
      eventId: series.eventId, seriesId, template: mergedTemplate,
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

    let retained: Record<string, unknown>[];
    let added: Record<string, unknown>[] = [];
    let removed: string[] = [];
    if (!rawDates) {
      // Template-only edit: every target keeps its own date and is re-stamped.
      retained = targets.map((r) => stamp(schoolDateOf(r.starts_at), r.id));
    } else {
      const wanted = new Set(rawDates.map((o) => o.date));
      const have = new Set(targets.map((r) => schoolDateOf(r.starts_at)));
      retained = targets.filter((r) => wanted.has(schoolDateOf(r.starts_at)))
        .map((r) => stamp(schoolDateOf(r.starts_at), r.id));
      added = [...wanted].filter((d) => !have.has(d)).sort().map((d) => stamp(d));
      // The database classifies these under lock: unstaffed ones are deleted,
      // staffed ones are closed and detached from the rule (never silently
      // dropped), exactly as the mock does.
      removed = targets.filter((r) => !wanted.has(schoolDateOf(r.starts_at))).map((r) => r.id);
    }

    // Every write (series split/update, shifts, audit row) is one transaction
    // in the database (migration 0023): a late failure rolls all of it back.
    await callRpc<unknown>(sb.rpc("apply_series_schedule_reconciliation", {
      p_series_id: seriesId, p_pivot_id: opportunityId, p_scope: scope,
      p_event_id: series.eventId, p_actor: actor,
      p_series: {
        title: mergedTemplate.title, description: mergedTemplate.description, details: mergedTemplate.details ?? "",
        location: mergedTemplate.location, start_time: mergedTemplate.startTime,
        duration_minutes: mergedTemplate.durationMinutes, capacity: mergedTemplate.capacity,
        hours_value: mergedTemplate.hoursValue, bonus_hours: mergedTemplate.bonusHours,
        // A `dates` schedule must be non-empty; fall back to the pivot's own
        // date so a split whose forward half is empty still stores a legal rule.
        schedule: forwardSchedule.kind === "dates" && forwardSchedule.dates.length === 0
          ? { kind: "dates", dates: [pivotDate] } : forwardSchedule,
        // "future" splits: the old rule keeps only the dates before the pivot
        // (an explicit list is well-defined for every schedule kind) or goes
        // away when nothing earlier survives.
        old_schedule: { kind: "dates", dates: earlier.map((r) => schoolDateOf(r.starts_at)) },
        delete_old: isFuture && earlier.length === 0,
      },
      p_retained: retained, p_added: added, p_removed: removed,
    }), "apply_series_schedule_reconciliation");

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
    if ("requiresSlip" in patch) dbPatch.requires_slip = !!patch.requiresSlip;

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
    // delete_event refuses (GZ010) when any shift has attended signups or
    // hours, removes the unattended signups otherwise, and audits itself.
    const { error } = await sb.rpc("delete_event", { p_id: eventId, p_actor: actor });
    if (error) throw rpcFailure("opportunity_events delete", error);
  },

  async archiveEvent(eventId, actor) {
    const { error } = await client().rpc("archive_event", { p_id: eventId, p_actor: actor });
    if (error) throw rpcFailure("opportunity_events archive", error);
  },

  async listSeries(eventId) {
    const sb = client();
    const { data, error } = await sb.from("opportunity_series").select("*")
      .eq("event_id", eventId).order("created_at", { ascending: true });
    if (error) throw new Error(`opportunity_series select failed: ${error.message}`);
    return ((data ?? []) as OpportunitySeriesRow[]).map(seriesFromRow);
  },

};
