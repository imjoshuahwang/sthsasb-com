// Pure assembly of the "Since you were last here" card (#197), shared by mock and Supabase.
import type { Notification, Recap, RecapLine } from "../../types";

/** A stamp younger than this is the same session; a new tab or reload does not move it. */
export const SESSION_GAP_MS = 30 * 60_000;

export type RecapInput = {
  /** Earned hours added since (not tied to an approved request; the request line covers those). */
  hoursAdded: number[];
  /** Notifications newer than the stamp (source for approvals, denials, promotions). */
  notifications: Pick<Notification, "kind">[];
  removedByStaff: number;
  newEvents: number;
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildRecap(since: string | null, i: RecapInput): Recap {
  if (!since) return { since: null, lines: [] };
  const lines: RecapLine[] = [];
  if (i.hoursAdded.length > 0) {
    const total = Math.round(i.hoursAdded.reduce((a, b) => a + b, 0) * 100) / 100;
    lines.push({ kind: "hours", count: i.hoursAdded.length, text: `${total >= 0 ? "+" : ""}${total}h added` });
  }
  const approved = i.notifications.filter((n) => n.kind === "hours_approved").length;
  const denied = i.notifications.filter((n) => n.kind === "hours_denied").length;
  if (approved + denied > 0) {
    const parts = [approved && `${plural(approved, "request")} approved`, denied && `${approved ? denied : plural(denied, "request")} denied`].filter(Boolean);
    lines.push({ kind: "requests", count: approved + denied, text: parts.join(", ") });
  }
  const shifts = i.notifications.filter((n) => n.kind === "promoted").length + i.removedByStaff;
  if (shifts > 0) lines.push({ kind: "shifts", count: shifts, text: `${plural(shifts, "shift")} changed` });
  if (i.newEvents > 0) lines.push({ kind: "events", count: i.newEvents, text: `${plural(i.newEvents, "new event")}` });
  return { since, lines };
}

/** The session guard, shared so both backends agree. */
export function shouldAdvance(stamp: string | null, now: string, dismiss: boolean, unseen: boolean): boolean {
  if (dismiss || stamp === null) return true;
  return !unseen && Date.parse(now) - Date.parse(stamp) >= SESSION_GAP_MS;
}
