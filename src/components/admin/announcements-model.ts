export const ANNOUNCEMENT_MAX_LENGTH = 280;

function localDateKey(now: Date) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Client-side feedback complements the server action's authoritative Zod
 * validation. Dates stay as civil dates so they do not shift a school day
 * when the browser and server use different UTC offsets. */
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
  if (activeUntil && activeUntil < localDateKey(now)) {
    return { text, error: "Choose today or a future expiry date." };
  }
  return { text };
}

export function announcementExpiryText(activeUntil: string) {
  if (!activeUntil) return "No expiry date";
  const date = new Date(`${activeUntil}T12:00:00`);
  if (Number.isNaN(date.valueOf())) return "Invalid expiry date";
  return `Expires after ${new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date)}`;
}

export function todayForDateInput(now = new Date()) {
  return localDateKey(now);
}
