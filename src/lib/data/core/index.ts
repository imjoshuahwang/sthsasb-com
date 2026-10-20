// Pure logic shared by the mock and Supabase backends. No I/O, no backend
// imports: both mock.ts and supabase.ts depend on this file, never on each
// other, so the two can't drift on slotting, counts or date handling.

import type { Opportunity, OpportunityWithCounts, ResolvedSignup, Signup, TriageCard } from "../../types";
import { DataRejection } from "../errors";

/** Raised by a write action when its target row doesn't exist, so callers
 *  can tell "nothing to do" (a real 404) apart from an unstructured 500.
 *  `status` gives a future caller a stable way to special-case it;
 *  anything that doesn't know about this class still sees a normal Error
 *  with a clear message. */
export class NotFoundError extends Error {
  status = 404;
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Today's calendar date in America/Los_Angeles, as "YYYY-MM-DD".
 *  `new Date().toISOString().slice(0, 10)` reads the UTC calendar date, which
 *  rolls over to tomorrow at 5pm/4pm Pacific (PDT/PST) — 7-8 hours before the
 *  Pacific day actually ends. Announcement expiry/active-window comparisons
 *  against that UTC date were expiring things a day early every evening.
 *  Intl.DateTimeFormat (not hand-rolled UTC-offset math) keeps this correct
 *  across the DST transition. */
export function pacificToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** What to restore when a triage decision is reverted: an explicit snapshot
 *  of the before-state, not "the opposite" of the decision. Attendance's
 *  before-state is null, not false, and a batch club decision has to name
 *  which clubs it touched so a later revert doesn't stomp ones some other
 *  admin has since re-reviewed. */
export type TriageRevertData =
  | { kind: "attendance"; signupId: string }
  | { kind: "hours_request"; requestId: string; awardedHoursEntryId: string | null }
  | { kind: "staffing"; cardId: string }
  | { kind: "clubs_batch"; clubIds: string[] }
  | { kind: "snooze"; cardId: string };

export function triageKindFromCardId(cardId: string): TriageCard["kind"] {
  if (cardId.startsWith("hoursreq:")) return "hours_request";
  if (cardId.startsWith("att:")) return "attendance";
  if (cardId.startsWith("staff:")) return "staffing";
  return "club_review"; // only "clubs:pending" is left
}

/** Active signups ordered by createdAt: the first `capacity` are confirmed,
 *  the rest are waitlist. Never stored, always derived. */
export function slotSignups(active: Signup[], capacity: number): ResolvedSignup[] {
  const sorted = [...active].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return sorted.map((x, i) => ({
    ...x,
    slot: i < capacity ? "confirmed" : "waitlist",
    position: i < capacity ? i + 1 : i - capacity + 1,
  }));
}

/** Opportunity plus the counts derived from its active-signup total. */
export function countsFor(o: Opportunity, active: number): OpportunityWithCounts {
  const confirmedCount = Math.min(active, o.capacity);
  return {
    ...o,
    confirmedCount,
    waitlistCount: active - confirmedCount,
    spotsLeft: Math.max(0, o.capacity - confirmedCount),
  };
}

/** Mirrors the opportunities_ends_after_starts_check constraint
 *  (ends_at >= starts_at, migration 0025) with a user-facing message instead
 *  of a raw DB error. */
export function assertEndsAfterStarts(startsAt: string, endsAt: string): void {
  if (new Date(endsAt).getTime() < new Date(startsAt).getTime()) {
    throw new DataRejection(409, "A shift can't end before it starts. Check the start and end times.");
  }
}
