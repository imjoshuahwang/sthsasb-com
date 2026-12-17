import { validateShiftDetails } from "../core/shift-details";
import type { DataAPI } from "../api";
import { assertCapacity, assertEndsAfterStarts, NotFoundError } from "../core";
import { OpportunityRow, OpportunityEventRow, oppFromRow } from "./rows";
import { opportunityWrite, type OpportunityWrite, writeFailure, rpcFailure, client, resolveForOpportunity, logAudit, fetchOpportunityRow, withCounts, bulkActiveCounts, attachCounts } from "./helpers";

export const opportunitiesDb: Pick<
  DataAPI,
  "listOpportunities" | "getOpportunity" | "createOpportunity" | "updateOpportunity" | "deleteOpportunity" | "archiveOpportunity"
> = {
  async listOpportunities(opts) {
    const sb = client();
    let q = sb.from("opportunities").select("*");
    if (!opts?.includeHidden) q = q.in("status", ["open", "closed"]).is("archived_at", null);
    const { data, error } = await q.order("starts_at", { ascending: true });
    if (error) throw new Error(`opportunities list failed: ${error.message}`);
    const opps = (data ?? []).map((r) => oppFromRow(r as OpportunityRow));
    if (opps.length === 0) return [];

    // One bulk count query for every opportunity on the page instead of one
    // withCounts() round trip per opportunity — the ~26-query student home
    // page and the admin dashboard's opportunity list both funnel through
    // here, and N separate `count: exact` queries against a shared-CPU
    // free-tier Postgres is the single biggest hit on Monday's load.
    const activeCounts = await bulkActiveCounts(sb, opps.map((o) => o.id));
    return opps.map((o) => attachCounts(o, activeCounts.get(o.id) ?? 0));
  },

  async getOpportunity(id) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, id);
    if (!row) return null;
    return withCounts(sb, oppFromRow(row));
  },

  async createOpportunity(input) {
    validateShiftDetails(input.details);
    const sb = client();

    // An omitted eventId means the caller predates parent events (admin
    // quick-add, the Gatsby create_event action). Wrap the shift in its own
    // single-shift event, field for field the way 0013's backfill wrapped
    // every legacy row — same title, same description as the welcome message,
    // same category/color, and 'Room 803' for an empty location.
    let eventId = input.eventId;
    if (!eventId) {
      const { data: evData, error: evErr } = await sb.from("opportunity_events").insert({
        name: input.title, welcome_message: input.description, category: input.category ?? "",
        default_location: input.location || "Room 803", color: input.color,
        created_by: input.createdBy,
      }).select().single();
      if (evErr) throw new Error(`opportunity_events insert failed: ${evErr.message}`);
      eventId = (evData as OpportunityEventRow).id;
    }

    const { data, error } = await sb.from("opportunities").insert(opportunityWrite({
      title: input.title, description: input.description, details: input.details ?? "", location: input.location,
      category: input.category ?? "", starts_at: input.startsAt, ends_at: input.endsAt, capacity: input.capacity,
      hours_value: input.hoursValue, color: input.color, image_url: input.imageUrl ?? null,
      status: input.status, publish_at: input.publishAt ?? null, created_by: input.createdBy,
      event_id: eventId, series_id: input.seriesId ?? null, bonus_hours: input.bonusHours ?? 0,
    })).select().single();
    if (error) {
      // Compensate the wrapper event we just minted; without this a failed
      // shift insert leaves a childless event on the planner screen.
      if (!input.eventId && eventId) await sb.from("opportunity_events").delete().eq("id", eventId);
      throw new Error(`opportunities insert failed: ${error.message}`);
    }
    const o = oppFromRow(data as OpportunityRow);
    await logAudit(sb, input.createdBy, "opportunity.create", "opportunity", o.id, `Created "${o.title}" (${o.capacity} spots)`);
    return o;
  },

  async updateOpportunity(id, patch, actor) {
    validateShiftDetails(patch.details);
    const sb = client();
    const before = await fetchOpportunityRow(sb, id);
    if (!before) throw new Error("opportunity not found");
    const beforeOpp = oppFromRow(before);
    if (typeof patch.capacity === "number" && patch.capacity < beforeOpp.capacity) {
      const confirmedCount = (await resolveForOpportunity(sb, id)).filter((x) => x.slot === "confirmed").length;
      assertCapacity({ newCapacity: patch.capacity, confirmedCount });
    }
    assertEndsAfterStarts(
      "startsAt" in patch ? (patch.startsAt as string) : beforeOpp.startsAt,
      "endsAt" in patch ? (patch.endsAt as string) : beforeOpp.endsAt,
    );

    const dbPatch: OpportunityWrite = {};
    if ("title" in patch) dbPatch.title = patch.title;
    if ("description" in patch) dbPatch.description = patch.description;
    if ("details" in patch) dbPatch.details = patch.details;
    if ("location" in patch) dbPatch.location = patch.location;
    if ("category" in patch) dbPatch.category = patch.category;
    if ("startsAt" in patch) dbPatch.starts_at = patch.startsAt;
    if ("endsAt" in patch) dbPatch.ends_at = patch.endsAt;
    if ("capacity" in patch) dbPatch.capacity = patch.capacity;
    if ("hoursValue" in patch) dbPatch.hours_value = patch.hoursValue;
    if ("color" in patch) dbPatch.color = patch.color;
    if ("imageUrl" in patch) dbPatch.image_url = patch.imageUrl;
    if ("status" in patch) dbPatch.status = patch.status;
    if ("publishAt" in patch) dbPatch.publish_at = patch.publishAt;
    if ("createdBy" in patch) dbPatch.created_by = patch.createdBy;
    if ("eventId" in patch) dbPatch.event_id = patch.eventId;
    if ("seriesId" in patch) dbPatch.series_id = patch.seriesId;
    if ("bonusHours" in patch) dbPatch.bonus_hours = patch.bonusHours;

    const { data, error } = await sb.from("opportunities").update(opportunityWrite(dbPatch)).eq("id", id).select().single();
    if (error) throw writeFailure("opportunities update", error);
    const after = oppFromRow(data as OpportunityRow);

    const changed = Object.keys(patch).filter(
      (k) => (beforeOpp as unknown as Record<string, unknown>)[k] !== (after as unknown as Record<string, unknown>)[k],
    );
    await logAudit(sb, actor, "opportunity.update", "opportunity", after.id, `Edited "${after.title}": ${changed.join(", ") || "no-op"}`);
    return after;
  },

  async deleteOpportunity(id, actor) {
    const sb = client();
    const row = await fetchOpportunityRow(sb, id);
    if (!row) throw new NotFoundError(`opportunity ${id} not found`);
    // delete_opportunity refuses (GZ010) when history exists and audits itself.
    const { error } = await sb.rpc("delete_opportunity", { p_id: id, p_actor: actor });
    if (error) throw rpcFailure("opportunities delete", error);
  },

  async archiveOpportunity(id, actor) {
    const { error } = await client().rpc("archive_opportunity", { p_id: id, p_actor: actor });
    if (error) throw rpcFailure("opportunities archive", error);
  },

  // --- Parent events, series, and recurrence -------------------------------

};
