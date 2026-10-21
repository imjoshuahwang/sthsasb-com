/** Shared by every password field on the student page. */
export const MIN_PASSWORD_LENGTH = 8;

export function passwordError(password: string): string | null {
  return password.length >= MIN_PASSWORD_LENGTH
    ? null
    : `Enter a password of at least ${MIN_PASSWORD_LENGTH} characters.`;
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);

/** "14.5h → 16.5h" while an admin types an adjustment; null when there is nothing to preview. */
export function hoursPreview(total: number, delta: string): string | null {
  if (delta.trim() === "") return null;
  const hours = Number(delta);
  if (!Number.isFinite(hours) || hours === 0) return null;
  return `${fmt(total)}h → ${fmt(total + hours)}h`;
}

/** Top-to-bottom order of the student detail page body. Password reset and delete live inside "danger". */
export const STUDENT_DETAIL_SECTIONS = [
  "add-hours", "hours-history", "profile", "signups", "note", "danger",
] as const;
