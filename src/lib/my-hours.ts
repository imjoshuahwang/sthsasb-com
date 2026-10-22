import type { HoursRequest } from "@/lib/types";

/** Hours rounded to cents: district hours come in quarters (16.25h must stay
 *  16.25h); this only kills float noise like 0.5833333333. The one definition. */
export const roundHours = (n: number) => Math.round(n * 100) / 100;

/** Only this student's own hours requests, newest first. Email match is
 *  case-insensitive so a mixed-case stored email can't hide a request. */
export function ownHoursRequests(requests: HoursRequest[], email: string): HoursRequest[] {
  const me = email.trim().toLowerCase();
  return requests
    .filter((r) => r.studentEmail.trim().toLowerCase() === me)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** "hours_request" -> "hours request" (every underscore, not just the first). */
export function sourceLabel(source: string): string {
  return source.replaceAll("_", " ");
}

/** Progress toward the semester goal, with the sentence a screen reader gets. */
export function hoursProgress(total: number, goal: number) {
  const remaining = roundHours(Math.max(0, goal - total));
  const pct = Math.min(100, Math.round((total / goal) * 100));
  const head = `${roundHours(total)} of ${goal} hours`;
  return { pct, remaining, label: remaining === 0 ? `${head}, goal met` : `${head}, ${remaining} to go` };
}

/** This student's place on the board (ties share a rank), even when they are
 *  outside the top few. Null when they have no hours or are not on the list. */
export function ownRank(rows: { email: string; hours: number }[], email: string) {
  const me = email.trim().toLowerCase();
  const ranked = rows.filter((r) => r.hours > 0);
  const mine = ranked.find((r) => r.email.trim().toLowerCase() === me);
  if (!mine) return null;
  return { rank: ranked.filter((r) => r.hours > mine.hours).length + 1, hours: mine.hours, of: ranked.length };
}

/** Same answer as ownRank, from the identity-free earnerHours list on the cached
 *  leaderboard plus this student's own total (one bounded query). */
export function ownRankFromBoard(earnerHours: number[], hours: number) {
  if (!(hours > 0)) return null;
  return { rank: earnerHours.filter((h) => h > hours).length + 1, hours, of: earnerHours.length };
}

/** How many items are newer than the last-seen ISO timestamp. */
export function unseenCount(items: { at: string }[], seenAt: string | null): number {
  return seenAt === null ? items.length : items.filter((i) => i.at > seenAt).length;
}
