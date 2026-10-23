export type TriageKind = "attendance" | "staffing" | "hours_request";

/** Why an hours request deserves a second look (warn-only; never blocks a
 *  decision). Computed read-side when the deck loads, never stored. */
export type TriageFlag = "duplicate" | "large" | "future_or_old" | "no_shift_match";

/**
 * One decision card in the Gatsby triage deck. `id` is deterministic — it
 * encodes the kind and the subject — so a decision can be replayed against
 * the underlying record without the client holding any state.
 */
export interface TriageCard {
  id: string;
  kind: TriageKind;
  question: string; // the whole card, in one line
  context: string; // when/where, one line
  meta: string | null; // consequence of Yes, e.g. "+4h"
  yesLabel: string;
  noLabel: string;
  /** hours_request cards only: who asked and for how many hours (bulk preview). */
  studentName?: string;
  hours?: number;
  /** hours_request cards only: odd-request flags; absent when clean. */
  flags?: TriageFlag[];
}

/** "remind_later" is the only outcome resolveTriageCard persists without
 *  touching the underlying record — it snoozes the card (see
 *  Store.triageSnoozedUntil / the `triage_snoozes` table) so it resurfaces
 *  instead of being decided. The deck's "skip" (up-swipe) gesture never
 *  reaches the server at all — it's a client-only reorder — so it isn't a
 *  member of this type. */
export type TriageDecision = "yes" | "no" | "remind_later";

/**
 * One resolved triage decision, kept for the day's undo/history timeline.
 * `sessionId` groups every card decided in one continuous visit to a kind's
 * deck (minted client-side when the deck is opened) — that grouping is what
 * "undo the deck I just did" reverts. Revert-only-what's-needed-to-reverse
 * data (which signup, which hours entry) lives server-side
 * next to this row and is deliberately NOT part of this type — the client
 * only ever needs the id to ask for a revert, never the mechanics of one.
 */
export interface TriageHistoryEntry {
  id: string;
  sessionId: string;
  cardId: string;
  kind: TriageKind;
  decision: TriageDecision;
  summary: string; // same message resolveTriageCard returned at decision time
  actor: string;
  at: string;
  revertedAt: string | null;
  revertedBy: string | null;
  /** Why a revert was refused, if it was — e.g. the underlying record moved
   *  on since. Null unless a revert attempt failed and left this un-reverted. */
  revertBlockedReason?: string | null;
}

/**
 * A student's self-reported ask for hours ASB didn't track directly (e.g. an
 * off-roster volunteer shift). Sits in the triage deck until an admin/staff
 * member approves (grants the hours via adjustHours) or denies it.
 */
export interface HoursRequest {
  id: string;
  studentEmail: string;
  studentName: string;
  hours: number;
  justification: string;
  voucherNote?: string | null; // optional supporting note/reference, e.g. "signed slip with Ms. X"
  status: "pending" | "approved" | "denied";
  createdAt: string;
  resolvedAt?: string | null;
  resolvedBy?: string | null;
}
