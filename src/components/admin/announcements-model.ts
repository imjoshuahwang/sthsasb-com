import { schoolDateOf } from "@/lib/opportunities/schedule";

export const ANNOUNCEMENT_MAX_LENGTH = 280;

/** Client-side feedback complements the server action's authoritative Zod
 * validation. The input's minimum date is anchored to the Santa Teresa school
 * day so server-rendered markup cannot disagree with a browser in another
 * timezone during hydration. */
export function validateAnnouncement(
  body: string,
  activeUntil: string,
  now = new Date(),
): { text: string; error?: string } {
  const text = body.trim();
  if (!text) return { text, error: "Enter an announcement before posting." };
  if (text.length > ANNOUNCEMENT_MAX_LENGTH) {
    return { text, error: `Announcements can be at most ${ANNOUNCEMENT_MAX_LENGTH} characters.` };
  }
  if (activeUntil && activeUntil < schoolDateOf(now)) {
    return { text, error: "Choose today or a future expiry date." };
  }
  return { text };
}

export function announcementExpiryText(activeUntil: string) {
  if (!activeUntil) return "No expiry date";
  // Noon UTC formatted in UTC keeps the calendar date fixed in every runtime zone.
  const date = new Date(`${activeUntil}T12:00:00Z`);
  if (Number.isNaN(date.valueOf())) return "Invalid expiry date";
  return `Expires after ${new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date)}`;
}

export function todayForDateInput(now = new Date()) {
  return schoolDateOf(now);
}

/** DOM id and React key come from the record id, never from the body text. */
export function announcementDomId(id: string) {
  return `announcement-${id}`;
}

/** Ids present now but not before. `null` = first render, nothing is "new". */
export function newAnnouncementIds(previous: string[] | null, current: { id: string }[]) {
  if (!previous) return [];
  const seen = new Set(previous);
  return current.map((a) => a.id).filter((id) => !seen.has(id));
}
