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

// ---------------------------------------------------------------------------
// Shared write rules. Both backends call these, so a rule can't exist on one
// side only. Validation failures are 422, state conflicts are 409.
// ---------------------------------------------------------------------------

export const HOURS_REQUEST_MAX_HOURS = 24;
export const HOURS_REQUEST_MAX_JUSTIFICATION = 1000;
export const HOURS_REQUEST_MAX_PENDING = 5;

/** hours_entries.hours is numeric(6,2); migration 0015 CHECKs the same range. */
export function assertHoursAdjustment(hours: number): void {
  if (!Number.isFinite(hours) || Math.abs(hours) > 999) {
    throw new DataRejection(422, "Hours adjustment must be between -999 and 999.");
  }
}

/** Mirrors the limits added in migration 0026. `pendingCount` is the
 *  student's current pending requests. */
export function assertHoursRequest(input: { hours: number; justification: string; pendingCount: number }): void {
  if (!Number.isFinite(input.hours) || input.hours <= 0 || input.hours > HOURS_REQUEST_MAX_HOURS) {
    throw new DataRejection(422, `A request must be more than 0 and at most ${HOURS_REQUEST_MAX_HOURS} hours.`);
  }
  if (input.justification.length > HOURS_REQUEST_MAX_JUSTIFICATION) {
    throw new DataRejection(422, `Keep the justification under ${HOURS_REQUEST_MAX_JUSTIFICATION} characters.`);
  }
  if (input.pendingCount >= HOURS_REQUEST_MAX_PENDING) {
    throw new DataRejection(409, `You already have ${HOURS_REQUEST_MAX_PENDING} pending requests. Wait for a review before sending another.`);
  }
}

/** Signup eligibility: open and not yet ended. */
export function assertSignupOpen(opp: { status: string; endsAt: string }, now: number = Date.now()): void {
  if (opp.status !== "open") {
    throw new DataRejection(
      409,
      opp.status === "closed" ? "Signups are closed for this event." : "That event isn't open for signups yet.",
    );
  }
  if (new Date(opp.endsAt).getTime() <= now) {
    throw new DataRejection(409, "That event has already ended.");
  }
}

/** Ends the 409 assertCapacity throws; the admin UI keys its confirm off it. */
export const CAPACITY_CONFIRM_HINT = "Confirm to continue.";

/** Lowering capacity under the confirmed count bumps people to the waitlist,
 *  so it needs an explicit confirm. */
export function assertCapacity(input: { newCapacity: number; confirmedCount: number; confirmed?: boolean }): void {
  const bumped = input.confirmedCount - input.newCapacity;
  if (bumped > 0 && !input.confirmed) {
    throw new DataRejection(
      409,
      `Lowering capacity to ${input.newCapacity} moves ${bumped} confirmed ${bumped === 1 ? "student" : "students"} to the waitlist. ${CAPACITY_CONFIRM_HINT}`,
    );
  }
}

/** Waitlist guard: nobody earns hours for a shift they weren't confirmed on.
 *  Un-ticking stays allowed at any slot. */
export function assertAttendanceAllowed(input: { attended: boolean; slot: ResolvedSignup["slot"] | undefined }): void {
  if (input.attended && input.slot === "waitlist") {
    throw new DataRejection(409, "That student is on the waitlist — move them into a confirmed spot before marking attendance.");
  }
}

export type CardRef =
  | { kind: "hours_request"; id: string }
  | { kind: "attendance"; id: string }
  | { kind: "staffing"; id: string }
  | { kind: "club_review"; id: null };

const CARD_PREFIX = { hours_request: "hoursreq:", attendance: "att:", staffing: "staff:" } as const;

export function encodeCardId(ref: CardRef): string {
  return ref.kind === "club_review" ? "clubs:pending" : `${CARD_PREFIX[ref.kind]}${ref.id}`;
}

export function decodeCardId(cardId: string): CardRef | null {
  if (cardId === "clubs:pending") return { kind: "club_review", id: null };
  for (const kind of ["hours_request", "attendance", "staffing"] as const) {
    const p = CARD_PREFIX[kind];
    if (cardId.startsWith(p) && cardId.length > p.length) return { kind, id: cardId.slice(p.length) };
  }
  return null;
}
