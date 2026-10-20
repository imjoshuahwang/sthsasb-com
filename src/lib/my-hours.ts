import type { HoursRequest } from "@/lib/types";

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
