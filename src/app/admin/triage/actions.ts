"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { ActionError, staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicLeaderboard } from "@/lib/data/public-cache";
import type { TriageCard, TriageHistoryEntry } from "@/lib/types";
import { revalidateAdmin } from "../revalidate";

const triageSchema = z.object({
  cardId: z.string().min(1),
  decision: z.enum(["yes", "no", "remind_later"]),
  kind: z.enum(["attendance", "staffing", "club_review", "hours_request"]),
  // Minted client-side once per visit to a kind's deck — groups every card
  // decided in that sitting so "undo the deck I just did" knows where it
  // starts. Omitted calls (Gatsby's own actions, tests) each get their own
  // singleton session in the data layer.
  sessionId: z.string().min(1).optional(),
});

// Only these two kinds can move a student's hours total: attendance
// decisions flip a signup's attended flag (which feeds the hours calc), and
// hours_request decisions directly grant/deny hours. Staffing delegation and
// club review never touch a student's hours, so re-deriving the public
// leaderboard for those is wasted work — and briefly serves a stale
// re-render for everything else after every triage card, regardless of kind.
const HOURS_AFFECTING_KINDS: ReadonlySet<TriageCard["kind"]> = new Set(["attendance", "hours_request"]);

/** A data-layer "no" (ok: false) surfaces its own message, as before. */
function refuse(message: string): never {
  throw new ActionError(message);
}

/** One card, one answer. Returns the next deck so the client never refetches. */
export async function resolveTriageCardAction(
  input: z.infer<typeof triageSchema>,
): Promise<ActionResult<{ message: string; cards: TriageCard[]; historyId?: string }>> {
  return staffAction("Couldn't record that decision.", async (session) => {
    const { cardId, decision, kind, sessionId } = triageSchema.parse(input);
    const result = await db.resolveTriageCard({ cardId, decision, actor: session.email, sessionId });
    if (!result.ok) refuse(result.message);
    revalidateAdmin();
    if (HOURS_AFFECTING_KINDS.has(kind)) revalidatePublicLeaderboard();
    return { message: result.message, cards: await db.listTriageCards(), historyId: result.historyId };
  });
}

/** Today's timeline — newest first, whether or not it's been undone (the
 *  panel shows the whole day so an admin can see what already got reverted). */
export async function listTriageHistoryAction(): Promise<ActionResult<TriageHistoryEntry[]>> {
  return staffAction("Couldn't load today's decisions.", () => db.listTriageHistory());
}

/** Undoes exactly one past decision — "re-see the card I just swiped",
 *  generalized to any single entry in today's timeline. */
export async function undoTriageDecisionAction(
  historyId: string,
): Promise<ActionResult<{ message: string; cards: TriageCard[]; history: TriageHistoryEntry[] }>> {
  return staffAction("Couldn't undo that decision.", async (session) => {
    const result = await db.undoTriageDecision({ historyId, actor: session.email });
    if (!result.ok) refuse(result.message);
    revalidateAdmin();
    revalidatePublicLeaderboard();
    const [cards, history] = await Promise.all([db.listTriageCards(), db.listTriageHistory()]);
    return { message: result.message, cards, history };
  });
}

/** Undoes one decision and everything not-yet-undone after it in today's
 *  timeline — "undo the deck I just did" (pass that deck's first entry) and
 *  "roll back to this point" (pass any entry) are the same operation. */
export async function undoTriageFromAction(
  historyId: string,
): Promise<ActionResult<{ message: string; cards: TriageCard[]; history: TriageHistoryEntry[] }>> {
  return staffAction("Couldn't undo that.", async (session) => {
    const result = await db.undoTriageFrom({ historyId, actor: session.email });
    if (!result.ok) refuse(result.message);
    revalidateAdmin();
    revalidatePublicLeaderboard();
    const [cards, history] = await Promise.all([db.listTriageCards(), db.listTriageHistory()]);
    return { message: result.message, cards, history };
  });
}
