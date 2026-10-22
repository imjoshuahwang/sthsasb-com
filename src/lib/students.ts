import { REQUIRED_ADMIN_EMAILS_LITERAL } from "../../config/db-literals";
// Who counts as a student, and who counts as staff. The leaderboard, class
// standings, and every public ranking run through here — staff accounts
// (the admin logins, anyone hand-granted hours) are split
// off by domain, not by a list of names that would go stale the moment a
// teacher changes. The two predicates below are mirrors of each other on
// purpose: every account belongs to at most one population, never both.

import type { GradeLevel } from "./types";

/** The district's student ID format: exactly eight digits. Shared so every
 *  place that collects a student ID — registration (login/actions.ts) and
 *  the post-signup profile wizard (welcome/actions.ts) — enforces the same
 *  shape instead of drifting (one used to check "non-empty" only). */
export const STUDENT_ID_REGEX = /^\d{8}$/;

// This is a product ownership invariant, not an environment default. A set
// ADMIN_EMAILS value replaces a `??` fallback entirely, so keeping the ASB advisor
// only in the fallback let a stale production allowlist silently demote him.
export const REQUIRED_ADMIN_EMAILS: string[] = [...REQUIRED_ADMIN_EMAILS_LITERAL];

export function isValidStudentId(studentId: string): boolean {
  return STUDENT_ID_REGEX.test(studentId);
}

/** Administrators are operators, not part of either ASB population. Keeping
 * this beside the population predicates lets rankings and operational totals
 * exclude them without importing the request-bound auth module. */
export function adminEmails(): string[] {
  const configured = process.env.ADMIN_EMAILS?.trim()
    ? process.env.ADMIN_EMAILS
    : "imjoshuahwang@gmail.com";

  return [...new Set([
    ...REQUIRED_ADMIN_EMAILS,
    ...configured.split(",").map((email) => email.trim().toLowerCase()).filter(Boolean),
  ])];
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}

export function studentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
}

/** The district domain without the student subdomain — teachers and staff. */
export function staffDomain(): string {
  return process.env.ALLOWED_STAFF_DOMAIN ?? "esuhsd.org";
}

export function isStudentEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return !isAdminEmail(normalized) && normalized.endsWith(`@${studentDomain()}`);
}

/**
 * Staff = district domain, minus the students. The isStudentEmail() guard has
 * to come first: `@students.esuhsd.org` also ends in `@esuhsd.org`'s suffix
 * once you drop the `@`, and a student landing on the teacher board would be
 * the same bug in the other direction.
 */
export function isStaffEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return !isAdminEmail(e) && !isStudentEmail(e) && e.endsWith(`@${staffDomain()}`);
}

/** "ava" -> "Ava", "JORDAN" -> "Jordan", "o'connor" -> "O'Connor". The district
 *  export is inconsistently cased and it lands straight on a public page. */
function titleCase(word: string): string {
  return word.replace(/[^-'’]+/g, (p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());
}

/**
 * "Joshua Hwang" -> "Joshua H." — the only form a name takes publicly. Never a
 * full surname, never an email.
 *
 * Two rules the roster forced:
 *  - The initial comes from the token *after* the first name, not the last one.
 *    Compound surnames are known by their first half, so "Kaela Dacanay Pelayo"
 *    is Kaela D. and "Christopher Dela cruz" is Christopher D. Taking the last
 *    token renamed both of them to somebody else.
 *  - A single-word roster entry ("Yuika") has no surname to initial, so it
 *    renders as just the name. Inventing an initial would be inventing data.
 */
export function displayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return titleCase(parts[0]);
  return `${titleCase(parts[0])} ${parts[1][0].toUpperCase()}.`;
}

/** Full name for admin-only surfaces, cased consistently with displayName() so
 *  "timothy trotto" and "Timothy T." read as the same man on two pages. */
export function properName(fullName: string): string {
  return fullName.trim().split(/\s+/).map(titleCase).join(" ");
}

export function toGradeLevel(v: unknown): GradeLevel | null {
  const n = typeof v === "string" ? Number(v) : v;
  return n === 9 || n === 10 || n === 11 || n === 12 ? n : null;
}
