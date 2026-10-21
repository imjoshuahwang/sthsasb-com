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
