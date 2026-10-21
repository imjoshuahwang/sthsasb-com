// Non-exported-action helpers for ./actions.ts. Deliberately NOT "use server":
// these are plain functions, so they are not exposed as Server Action endpoints.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/data";
import { allowedStudentDomain } from "@/lib/auth";
import { mintSessionCookie, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth/session";
import { resolveRedirect } from "@/lib/auth/redirect";
import { distributedThrottleEnabled } from "@/lib/auth/throttle";
import { safeEqual } from "@/lib/auth/password";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, GRADE_LEVELS, OFFICER_ROLES,
  type GradeLevel, type OfficerRole, type OfficerScope, type Role,
} from "@/lib/types";

// P0-2: `72627` was committed to .env.example and is in git history — any
// deploy still running it is running a code the whole internet can read.
const KNOWN_LEAKED_SETUP_CODES = new Set(["72627"]);

// In-memory per-email lockout. Resets on deploy/cold-start — acceptable for
// an MVP with one server instance; distributed rate limiting is deferred.
//
// Sign-in and registration count into SEPARATE buckets. Sharing one bucket
// looked tidier but handed anyone a denial-of-service: ten junk registrations
// aimed at victim@students.esuhsd.org (no password needed — they all fail on
// the uniqueness constraint) would trip the counter, and the victim's next
// real sign-in would be told "too many attempts" for fifteen minutes.
//
// TODO(P0-audit): this `Map` lives in one server process's memory. It resets
// on every cold start and is NOT shared across instances — on Vercel (or any
// multi-instance/serverless deploy) an attacker who fans requests across
// instances, or simply waits for a redeploy/cold start, sees the counter
// reset to zero and the lockout never actually engages. It also only ever
// protects a single-instance deploy, which happens to be what this app runs
// today. No Redis/KV or other shared store is wired into this project (see
// wave 1B's audit — checked, none exists), so standing up durable
// cross-instance rate limiting is out of scope for this pass. Follow-up:
// wire a durable/shared counter (e.g. Upstash Redis, or Supabase itself via
// a `login_attempts` table with a DB-side window check) before relying on
// this for real abuse resistance in a multi-instance deploy.
type LockoutScope = "signin" | "register";
const MAX_ATTEMPTS = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const THROTTLE_UNAVAILABLE_MESSAGE = "Sign-in is temporarily unavailable. Please try again in a few minutes.";
export const DUPLICATE_ACCOUNT_MESSAGE = "An account with that email already exists.";
/** True only for the data layer's duplicate-email error, not any createAccount failure. */
export const isDuplicateAccountError = (e: unknown) => e instanceof Error && e.message === DUPLICATE_ACCOUNT_MESSAGE;
const failures = new Map<string, { count: number; resetAt: number }>();

// Keyed on email AND address so one attacker cannot lock the real owner out
// from a different address.
function lockoutKey(scope: LockoutScope, email: string, address: string): string {
  return `${scope}:${email}:${address}`;
}

export function underLockout(scope: LockoutScope, email: string, address: string): boolean {
  if (distributedThrottleEnabled()) return false;
  const key = lockoutKey(scope, email, address);
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

export function recordFailure(scope: LockoutScope, email: string, address: string) {
  if (distributedThrottleEnabled()) return;
  const key = lockoutKey(scope, email, address);
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now > entry.resetAt) {
    failures.set(key, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailures(scope: LockoutScope, email: string, address: string) {
  if (distributedThrottleEnabled()) return;
  failures.delete(lockoutKey(scope, email, address));
}

export function collapseWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

/** Shown when deriveRole fails closed: the address is not admin, student or staff. */
export const noRoleMessage = () =>
  `That email isn't a school address, so it can't sign in. Use your @${allowedStudentDomain()} or district email.`;

export async function establishSession(
  email: string, name: string, role: Role, next: string | null, sessionGeneration: number,
) {
  // Staff/admin never carry a StudentProfile, so they're trivially
  // "complete". This is the one DB lookup that actually has to happen here:
  // it both decides the immediate redirect below AND becomes the cookie's
  // `profileComplete` value that src/proxy.ts and src/app/(site)/page.tsx
  // trust from then on without a DB call of their own.
  const profileComplete = role !== "student" || !!(await db.getStudentProfile(email));

  const jar = await cookies();
  jar.set(
    SESSION_COOKIE,
    mintSessionCookie({ email, name, profileComplete, sessionGeneration }),
    sessionCookieOptions,
  );

  // A fresh registration always sets a StudentProfile in the same request
  // (see the `register` action below), so this only ever fires for a
  // returning student whose account predates register-wizard.tsx. Redirect
  // straight to /welcome here — rather than to resolveRedirect's target and
  // letting src/proxy.ts catch the follow-up request — because this redirect
  // is issued from inside a Server Action. The client runs that as a
  // same-transition RSC fetch rather than a full document load, and if
  // Proxy 30x's THAT fetch to a second location, the browser's address bar
  // is observed to stay on the first target while the second target's
  // content renders (caught live testing this feature). Redirecting to the
  // final destination in one hop sidesteps the mismatch entirely.
  if (role === "student" && !profileComplete) {
    redirect("/welcome");
  }

  redirect(resolveRedirect(next, role));
}
const stringField = z.string().transform((s) => s ?? "");

export const registerSchema = z.object({
  name: stringField,
  email: stringField,
  password: stringField,
  inviteCode: stringField,
  next: stringField,
  // Student-only profile fields. Empty/omitted for staff & admin registration.
  studentId: stringField,
  gradeLevel: stringField,
  asbPeriod: stringField,
  officerScope: stringField,
  officerRole: stringField,
});

export const signInSchema = z.object({
  email: stringField,
  password: stringField,
  next: stringField,
});

export type StudentProfileInput = {
  gradeLevel: GradeLevel; studentId: string; asbPeriod: string;
  officerScope: OfficerScope; officerRole: OfficerRole | null;
};

/** Staff/admin invite-code gate. Returns an error message, or null when allowed. */
export function checkInvite(email: string, address: string, inviteCode: string, needsInviteCode: boolean): string | null {
  if (needsInviteCode) {
    const setupCode = process.env.ADMIN_SETUP_CODE;
    if (!setupCode) {
      recordFailure("register", email, address);
      return "Staff registration is turned off — ask Mr. Pham to set the invite code.";
    }
    // P0-2: refuse the leaked sample code outright in production.
    if (process.env.NODE_ENV === "production" && KNOWN_LEAKED_SETUP_CODES.has(setupCode)) {
      recordFailure("register", email, address);
      return "Staff registration is turned off — the invite code needs to be rotated first.";
    }
    if (!inviteCode) {
      recordFailure("register", email, address);
      return "Staff accounts need the invite code from Mr. Pham.";
    }
    if (!safeEqual(inviteCode, setupCode)) {
      recordFailure("register", email, address);
      return "That invite code isn't right.";
    }
  }
  return null;
}

/** Validates the wizard's student fields. Returns the profile or an error message. */
export function parseStudentProfile(
  d: { studentId: string; gradeLevel: string; asbPeriod: string; officerScope: string; officerRole: string },
): { profile: StudentProfileInput } | { error: string } {
  const studentId = d.studentId.trim();
  const gradeLevelNum = Number(d.gradeLevel);
  const asbPeriod = collapseWhitespace(d.asbPeriod);
  const officerScope = d.officerScope.trim();
  const officerRole = d.officerRole.trim();

  if (!/^\d{8}$/.test(studentId)) {
    return { error: "Student ID must be 8 digits." };
  }
  if (!GRADE_LEVELS.includes(gradeLevelNum as GradeLevel)) {
    return { error: "Select your grade level." };
  }
  if (!asbPeriod) {
    return { error: "Enter your ASB period." };
  }
  if (officerScope !== "none" && officerScope !== "class" && officerScope !== "exec_board") {
    return { error: "Check your officer selection and try again." };
  }
  if (officerScope === "none") {
    if (officerRole) return { error: "Check your officer selection and try again." };
  } else {
    const allowedRoles = officerScope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;
    if (!OFFICER_ROLES.includes(officerRole as OfficerRole) || !allowedRoles.includes(officerRole as OfficerRole)) {
      return { error: "Select your officer role." };
    }
  }

  const profile: StudentProfileInput = {
    gradeLevel: gradeLevelNum as GradeLevel,
    studentId,
    asbPeriod,
    officerScope,
    officerRole: officerScope === "none" ? null : (officerRole as OfficerRole),
  };
  return { profile };
}
