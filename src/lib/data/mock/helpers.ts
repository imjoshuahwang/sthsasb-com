// Shared helpers for the mock domains: triage history, signup resolution, shift plans.

import { DataRejection, ROSTER_MISSING_MESSAGE } from "../errors";
import type { EventPlan, Opportunity, OpportunityEvent, OpportunitySeries, OpportunityStatus, OpportunityWithCounts, ResolvedSignup, SchoolDate, ShiftTemplate, TriageDecision, TriageHistoryEntry } from "../../types";
import { expandScheduleDates, schoolDateOf, schoolTimeOf, schoolWallClockToInstant } from "../../opportunities";
import { countsFor, slotSignups, triageKindFromCardId, type TriageRevertData } from "../core";
import { type Store, id, log } from "./store";

/** Exactly what each triage decision changed, so undo restores that instead
 *  of guessing at "the opposite" — attendance's before-state is null, not
 *  false, and a batch club decision has to name which clubs it touched so a
 *  later revert doesn't stomp ones some other admin has since re-reviewed. */
export interface TriageHistoryRow extends TriageHistoryEntry {
  revert: TriageRevertData;
}

export function recordTriageHistory(
  s: Store, sessionId: string, cardId: string, decision: TriageDecision,
  summary: string, actor: string, revert: TriageRevertData,
): string {
  const entry: TriageHistoryRow = {
    id: id(s, "th"), sessionId, cardId, kind: triageKindFromCardId(cardId), decision, summary, actor,
    at: new Date().toISOString(), revertedAt: null, revertedBy: null, revertBlockedReason: null, revert,
  };
  s.triageHistory.unshift(entry);
  return entry.id;
}

/** The inverse of exactly what resolveTriageCard did for this one entry —
 *  restoring the pre-decision state, not just flipping the decision (an
 *  attendance card's pre-decision state is `null`, not `false`). Refuses
 *  rather than guesses when the underlying record has moved on since (some
 *  other admin already changed it further) so undo can never silently stomp
 *  a newer, unrelated change. */
export async function revertOneTriageEntry(
  s: Store, entry: TriageHistoryRow, actor: string,
): Promise<{ ok: boolean; message: string }> {
  if (entry.revertedAt) return { ok: false, message: "Already undone." };
  const r = entry.revert;

  if (r.kind === "attendance") {
    const su = s.signups.find((x) => x.id === r.signupId);
    if (!su) return { ok: false, message: "That signup no longer exists." };
    if (su.attended !== (entry.decision === "yes")) {
      return { ok: false, message: "Attendance has changed since — undo it by hand instead." };
    }
    su.attended = null;
    s.hours = s.hours.filter((h) => h.signupId !== r.signupId);
    log(s, actor, "triage.undo", "signup", r.signupId, `Undid attendance decision for ${su.studentName}`);
  } else if (r.kind === "hours_request") {
    const req = s.hoursRequests.find((x) => x.id === r.requestId);
    if (!req) return { ok: false, message: "That request no longer exists." };
    const decidedStatus = entry.decision === "yes" ? "approved" : "denied";
    if (req.status !== decidedStatus) {
      return { ok: false, message: "That request has changed since — undo it by hand instead." };
    }
    req.status = "pending";
    req.resolvedAt = null;
    req.resolvedBy = null;
    if (r.awardedHoursEntryId) s.hours = s.hours.filter((h) => h.id !== r.awardedHoursEntryId);
    log(s, actor, "triage.undo", "hours_request", r.requestId,
      `Undid ${decidedStatus} decision for ${req.studentName}'s ${req.hours}h request`);
  } else if (r.kind === "staffing") {
    if (!s.triageDecisions.has(r.cardId)) return { ok: false, message: "Already back in the queue." };
    s.triageDecisions.delete(r.cardId);
    log(s, actor, "triage.undo", "triage_card", r.cardId, "Undid staffing decision — back in the queue");
  } else if (r.kind === "clubs_batch") {
    const decidedStatus = entry.decision === "yes" ? "approved" : "deferred";
    let reverted = 0;
    for (const clubId of r.clubIds) {
      const c = s.clubs.find((x) => x.id === clubId);
      if (!c || c.reviewStatus !== decidedStatus) continue; // moved on since — don't stomp it
      c.reviewStatus = "pending";
      c.reviewedBy = null;
      c.reviewedAt = null;
      reverted += 1;
    }
    if (reverted === 0) return { ok: false, message: "Those club files have all changed since — nothing to undo." };
    log(s, actor, "triage.undo", "club", "batch", `Undid batch club decision — ${reverted} file(s) back to pending`);
  } else {
    if (!s.triageSnoozedUntil.has(r.cardId)) return { ok: false, message: "Already back in the queue." };
    s.triageSnoozedUntil.delete(r.cardId);
    log(s, actor, "triage.undo", "triage_card", r.cardId, "Undid snooze — back in the queue");
  }

  entry.revertedAt = new Date().toISOString();
  entry.revertedBy = actor;
  return { ok: true, message: "Undone." };
}

export function resolve(s: Store, opportunityId: string): ResolvedSignup[] {
  const opp = s.opportunities.find((o) => o.id === opportunityId);
  const active = s.signups.filter((x) => x.opportunityId === opportunityId && x.state === "active");
  return slotSignups(active, opp?.capacity ?? 0);
}

export function withCounts(s: Store, o: Opportunity): OpportunityWithCounts {
  return countsFor(o, resolve(s, o.id).length);
}

// ---------------------------------------------------------------------------
// Parent events, series, and recurrence
//
// Every date calculation below goes through src/lib/opportunities. There is
// deliberately no date arithmetic in this file: the planner's preview and the
// rows that get saved have to come from the same expander or they can disagree,
// and "the preview showed me four Tuesdays and it made five" is exactly the
// bug the shared module exists to make impossible.
// ---------------------------------------------------------------------------

/** An event plus its series and its dated shifts, counts included. */
export function planFor(s: Store, ev: OpportunityEvent, includeHidden = true): EventPlan {
  return {
    event: ev,
    series: s.series
      .filter((x) => x.eventId === ev.id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    shifts: s.opportunities
      .filter((o) => o.eventId === ev.id)
      // Same visibility rule as listOpportunities, so a student can never see
      // a shift through the event page that the board would have hidden.
      .filter((o) => (includeHidden ? true : !o.archivedAt && (o.status === "open" || o.status === "closed")))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .map((o) => withCounts(s, o)),
  };
}

/** A brand-new shift record. Builds only — the caller decides when (and
 *  whether) it reaches the store, which is what makes createEventPlan atomic. */
export function buildShift(
  s: Store,
  input: {
    eventId: string; seriesId: string | null; template: ShiftTemplate;
    startsAt: string; endsAt: string; status: OpportunityStatus;
    publishAt: string | null; imageUrl: string | null;
    color: string; category: string; createdBy: string; createdAt: string;
  },
): Opportunity {
  return {
    id: id(s, "op"),
    title: input.template.title,
    description: input.template.description,
    location: input.template.location,
    category: input.category,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    capacity: input.template.capacity,
    hoursValue: input.template.hoursValue,
    color: input.color,
    imageUrl: input.imageUrl,
    status: input.status,
    publishAt: input.publishAt,
    createdBy: input.createdBy,
    createdAt: input.createdAt,
    eventId: input.eventId,
    seriesId: input.seriesId,
    bonusHours: input.template.bonusHours,
  };
}

/** The template an existing shift represents. `durationMinutes` is ELAPSED
 *  time, matching expandSchedule: a two-hour shift is two real hours even on
 *  the weekend the clocks move. */
export function templateOf(o: Opportunity): ShiftTemplate {
  const elapsed = new Date(o.endsAt).getTime() - new Date(o.startsAt).getTime();
  return {
    title: o.title,
    description: o.description,
    location: o.location,
    startTime: schoolTimeOf(o.startsAt),
    durationMinutes: Math.max(1, Math.round(elapsed / 60_000)),
    capacity: o.capacity,
    hoursValue: o.hoursValue,
    bonusHours: o.bonusHours,
  };
}

/** Applies a partial template to a shift IN PLACE. A start-time or duration
 *  change keeps the shift on its own date and re-resolves the wall clock, so
 *  "move it to 4pm" moves every occurrence to 4pm local rather than shifting
 *  them all by a fixed number of milliseconds across a DST boundary. */
export function applyTemplate(o: Opportunity, patch: Partial<ShiftTemplate>) {
  if (patch.title !== undefined) o.title = patch.title;
  if (patch.description !== undefined) o.description = patch.description;
  if (patch.location !== undefined) o.location = patch.location;
  if (patch.capacity !== undefined) o.capacity = patch.capacity;
  if (patch.hoursValue !== undefined) o.hoursValue = patch.hoursValue;
  if (patch.bonusHours !== undefined) o.bonusHours = patch.bonusHours;
  if (patch.startTime === undefined && patch.durationMinutes === undefined) return;
  const current = templateOf(o); // read the old date/time BEFORE overwriting
  const startsAt = schoolWallClockToInstant(
    schoolDateOf(o.startsAt), patch.startTime ?? current.startTime,
  );
  const minutes = patch.durationMinutes ?? current.durationMinutes;
  o.startsAt = startsAt.toISOString();
  o.endsAt = new Date(startsAt.getTime() + minutes * 60_000).toISOString();
}

/** The same schedule, every date moved by the same whole-day delta. Used by
 *  copyEvent so the copy's repeat rule describes the copy's dates rather than
 *  the original's. Written as an exhaustive switch rather than one spread so
 *  each branch produces a single concrete schedule type. */

/** The earliest date any of these rules lands on, or null if there are none. */
export function earliestScheduleDate(list: OpportunitySeries[]): SchoolDate | null {
  return list.flatMap((sr) => expandScheduleDates(sr.schedule)).sort()[0] ?? null;
}

/** The name on file for an email, never a caller-supplied one: the roster
 *  import first, then the account, then the email itself. */
export function resolveStudentName(s: Store, email: string): string {
  const key = email.trim().toLowerCase();
  return s.importedPeople.get(key)?.trim() || s.accounts.get(key)?.name?.trim() || key;
}

/** The name the adjust_hours_bulk RPC files an entry under: the roster row's
 *  generated display_name (0030: preferred-or-first + last), else the email.
 *  Accounts and renames are deliberately not consulted, as in SQL. */
export function rosterName(s: Store, email: string): string {
  const key = email.trim().toLowerCase();
  const r = s.roster.get(key);
  const given = r?.preferredName?.trim() || r?.firstName;
  return (given && r?.lastName ? `${given} ${r.lastName}`.trim() : "") || key;
}

/** Mock twin of the students/hours/signups/messages roster FKs (0030). */
export function assertRostered(s: { roster: Map<string, unknown> }, email: string): void {
  if (!s.roster.has(email.trim().toLowerCase())) throw new DataRejection(422, ROSTER_MISSING_MESSAGE);
}

/** Mock twin of asb_table_members.student_email -> roster(email) ON UPDATE
 *  CASCADE (0044): the roster row re-keys and table membership follows. */
export function changeRosterEmail(s: Store, from: string, to: string): void {
  const row = s.roster.get(from);
  if (!row) return;
  s.roster.delete(from);
  s.roster.set(to, { ...row, email: to });
  for (const m of s.tableMembers) if (m.email === from) m.email = to;
}

/** Mock twin of the same FK's ON DELETE CASCADE (0044): the roster row goes
 *  and the student's table membership goes with it. */
export function deleteRosterRow(s: Store, email: string): void {
  s.roster.delete(email);
  s.tableMembers = s.tableMembers.filter((m) => m.email !== email);
}

/** Same refusal and message as the delete_* RPCs (GZ010): attended signups or
 *  any hours entry on these shifts mean history, so delete is refused. */
export function assertDeletable(s: Store, shiftIds: Set<string>): void {
  const attended = s.signups.filter((x) => shiftIds.has(x.opportunityId) && x.attended === true).length;
  const entries = s.hours.filter((h) => h.opportunityId && shiftIds.has(h.opportunityId));
  if (attended === 0 && entries.length === 0) return;
  const total = Math.round(entries.reduce((n, h) => n + h.hours, 0) * 100) / 100;
  throw new DataRejection(409, `This has ${attended} signups and ${total} h of credit. Archive it instead.`);
}

/** Archive hides from the student board and closes open shifts; history stays. */
export function archiveShifts(shifts: Opportunity[]): void {
  const at = new Date().toISOString();
  for (const o of shifts) {
    o.archivedAt = o.archivedAt ?? at;
    if (o.status === "open") o.status = "closed";
  }
}
