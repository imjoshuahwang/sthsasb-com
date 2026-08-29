// Who counts as a student. The leaderboard, class standings, and every public
// ranking run through here — staff accounts (phamma@esuhsd.org, the admin
// logins, anyone hand-granted hours) are excluded by domain, not by a list of
// names that would go stale the moment a teacher changes.

import type { GradeLevel } from "./types";

export function studentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
}

export function isStudentEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${studentDomain()}`);
}

/** "Joshua Hwang" -> "Joshua H." — the only form a name takes publicly. */
export function displayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

export function toGradeLevel(v: unknown): GradeLevel | null {
  const n = typeof v === "string" ? Number(v) : v;
  return n === 9 || n === 10 || n === 11 || n === 12 ? n : null;
}
