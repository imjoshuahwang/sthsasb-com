import type { Opportunity } from "../../types";
import type { DataAPI } from "../api";
import { assertCapacity, assertEndsAfterStarts, NotFoundError } from "../core";
import { validateShiftDetails } from "../core/shift-details";
import { id, wrapEvent, store, log, reslot } from "./store";
import { resolve, withCounts, assertDeletable, archiveShifts } from "./helpers";

export const opportunitiesDb: Pick<DataAPI, "listOpportunities" | "getOpportunity" | "createOpportunity" | "updateOpportunity" | "deleteOpportunity" | "archiveOpportunity"> = {
  async listOpportunities(opts) {
    const s = store();
    return s.opportunities
      .filter((o) => (opts?.includeHidden ? true : !o.archivedAt && (o.status === "open" || o.status === "closed")))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((o) => withCounts(s, o));
  },
  async getOpportunity(oid) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    return o ? withCounts(s, o) : null;
  },
  async createOpportunity(input) {
    validateShiftDetails(input.details);
    const s = store();
    const { eventId, seriesId, bonusHours, ...rest } = input;
    const createdAt = new Date().toISOString();
    // An omitted eventId is the LEGACY path — the admin quick-add form and the
    // Gatsby `create_event` action know nothing about parent events. Wrapping
    // the shift in its own single-shift event here is the running-app twin of
    // what migration 0013 does to the rows that predate the model, and it is
    // why both of those call sites keep working with no change at all.
    // A supplied-but-unknown eventId is a caller bug, not something to paper
    // over by minting a second event: the shift would end up orphaned from the
    // plan the caller meant to attach it to.
    const existing = eventId ? s.events.find((e) => e.id === eventId) : null;
    if (eventId && !existing) throw new Error("That event no longer exists.");
    const parent = existing ?? wrapEvent(s, { ...rest, createdAt });
    const o: Opportunity = {
      ...rest, details: rest.details ?? "", id: id(s, "op"), createdAt,
      eventId: parent.id, seriesId: seriesId ?? null, bonusHours: bonusHours ?? 0,
    };
    s.opportunities.push(o);
    log(s, input.createdBy, "opportunity.create", "opportunity", o.id, `Created "${o.title}" (${o.capacity} spots)`);
    return o;
  },
  async updateOpportunity(oid, patch, actor) {
    validateShiftDetails(patch.details);
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) throw new Error("opportunity not found");
    if (typeof patch.capacity === "number" && patch.capacity < o.capacity) {
      const confirmedCount = resolve(s, oid).filter((x) => x.slot === "confirmed").length;
      assertCapacity({ newCapacity: patch.capacity, confirmedCount });
    }
    const before = { ...o };
    assertEndsAfterStarts(patch.startsAt ?? o.startsAt, patch.endsAt ?? o.endsAt);
    Object.assign(o, patch, { id: o.id, createdAt: o.createdAt });
    reslot(s, o.id);
    const changed = Object.keys(patch).filter((k) => (before as unknown as Record<string, unknown>)[k] !== (o as unknown as Record<string, unknown>)[k]);
    log(s, actor, "opportunity.update", "opportunity", o.id, `Edited "${o.title}": ${changed.join(", ") || "no-op"}`);
    return o;
  },
  async deleteOpportunity(oid, actor) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) throw new NotFoundError(`opportunity ${oid} not found`);
    assertDeletable(s, new Set([oid]));
    s.signups = s.signups.filter((x) => x.opportunityId !== oid);
    s.opportunities = s.opportunities.filter((x) => x.id !== oid);
    log(s, actor, "opportunity.delete", "opportunity", oid, `Deleted "${o.title}"`);
  },

  async archiveOpportunity(oid, actor) {
    const s = store();
    const o = s.opportunities.find((x) => x.id === oid);
    if (!o) return;
    archiveShifts([o]);
    log(s, actor, "opportunity.archive", "opportunity", oid, `Archived "${o.title}"`);
  },

  // -------------------------------------------------------------------------
  // Parent events, series, and recurrence
  // -------------------------------------------------------------------------
};
