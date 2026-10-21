import type { TriageCard, TriageDecision, TriageHistoryEntry } from "../../types";

export interface TriageAPI {
  /** The Gatsby triage deck: every decision waiting on an adult, newest need first. */
  listTriageCards(): Promise<TriageCard[]>;
  /** `sessionId` groups every card resolved in one continuous visit to a
   *  kind's deck — omit it and each decision gets its own singleton session.
   *  `historyId` on a successful resolution is what a later undo targets. */
  resolveTriageCard(input: {
    cardId: string; decision: TriageDecision; actor: string; sessionId?: string;
  }): Promise<{ ok: true; message: string; historyId: string } | { ok: false; message: string }>;
  /** Today's decisions (school-timezone day), newest first — the undo
   *  timeline's data source. */
  listTriageHistory(): Promise<TriageHistoryEntry[]>;
  /** Reverts exactly one decision. Refuses (ok:false) if it was already
   *  reverted, or if the record it touched has since moved on in a way that
   *  makes an automatic revert unsafe — see each backend's revertOne. */
  undoTriageDecision(input: { historyId: string; actor: string }): Promise<{ ok: boolean; message: string }>;
  /** Reverts this decision and every not-yet-reverted decision that happened
   *  after it (newest first), regardless of session — this is both "undo the
   *  deck I just did" (pass that deck-session's first entry) and "roll back
   *  to this point in the timeline" (pass any entry). Partial failure is
   *  reported, not silently swallowed: entries that can't revert safely are
   *  skipped and named in the message, the rest still revert. */
  undoTriageFrom(input: { historyId: string; actor: string }): Promise<{ ok: boolean; message: string; revertedCount: number }>;
}
