/**
 * Who someone is, for permission purposes. Derived from the email address at
 * every read (see lib/auth/deriveRole) rather than trusted from the session
 * cookie — changing ADMIN_EMAILS takes effect on the next request instead of
 * requiring every outstanding cookie to be invalidated.
 *
 * admin   — ADMIN_EMAILS (the ASB advisor, Josh). Super-admin: password resets,
 *           role management.
 * staff   — any other @esuhsd.org address that registered with the invite
 *           code. Full admin shell minus the super-admin panels (password
 *           resets, role management) — everything else, including the
 *           leaderboard's admin breakdown, is staff-visible too.
 * student — @students.esuhsd.org. Student side only.
 */
export type Role = "admin" | "staff" | "student";

export interface SessionUser {
  email: string;
  name: string;
  role: Role;
  /** Convenience alias for role === "admin" (super-admin gates). */
  isAdmin: boolean;
  /** True for both admin and staff — the gate for /admin/* itself. */
  isStaff: boolean;
  /** Whether this student has completed their StudentProfile, read straight
   *  off the session cookie (see src/lib/auth/session.ts). `undefined` means
   *  the cookie predates this field (a pre-existing v1 session) — callers
   *  must fall back to a live `db.getStudentProfile` check in that case,
   *  same as src/proxy.ts does. Always `true` for staff/admin, who never
   *  have profiles. */
  profileComplete: boolean | undefined;
}

/** "deactivated" blocks sign-in but keeps every signup/hours/audit row
 *  intact and reversible. "deleted" behaves the same way to the outside
 *  world (no login, gone from rosters) — it is a soft delete, not a row
 *  purge, specifically so it can be undone. Never derive "kicked out" from
 *  anything else; this field is the only source of truth. */
export type AccountStatus = "active" | "deactivated" | "deleted" | "pending";

export interface Account {
  email: string;
  name: string;
  passwordHash: string;
  /** Persisted at registration for audit only. getSession() never reads it;
   *  the live role is always re-derived from the email. */
  role: Role;
  /** Bumped by setAccountPassword(); signed into the session cookie at login
   *  so getSession() can reject cookies minted before the last password
   *  reset. See P0-4 in the red-team audit. */
  sessionGeneration: number;
  status: AccountStatus;
  createdAt: string;
  updatedAt: string;
}
