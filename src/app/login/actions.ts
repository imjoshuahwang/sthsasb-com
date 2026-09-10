"use server";

// Credential auth: register, signIn, signOut. Next's Server Actions already
// reject cross-origin form posts (built-in origin check), and the session
// cookie is SameSite=Lax, so no separate CSRF token is needed here.

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/data";
import { emitOperationalEvent, emitOperationalEventForSubject, normalizeOperationalError } from "@/lib/ops/events";
import {
  allowedStudentDomain, deriveRole, isStaffDomainEmail, isStudentDomainEmail, isWellFormedEmail,
} from "@/lib/auth";
import { mintSessionCookie, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth/session";
import { hashPassword, verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { resolveRedirect } from "@/lib/auth/redirect";
import { beginLoginThrottle, distributedThrottleEnabled, resetLoginThrottlePair, THROTTLED_MESSAGE } from "@/lib/auth/throttle";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, GRADE_LEVELS, OFFICER_ROLES,
  type GradeLevel, type OfficerRole, type OfficerScope,
} from "@/lib/types";

export type AuthActionState = { error: string } | undefined;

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
const failures = new Map<string, { count: number; resetAt: number }>();

function lockoutKey(scope: LockoutScope, email: string): string {
  return `${scope}:${email}`;
}

function underLockout(scope: LockoutScope, email: string): boolean {
  if (distributedThrottleEnabled()) return false;
  const key = lockoutKey(scope, email);
  const entry = failures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failures.delete(key);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(scope: LockoutScope, email: string) {
  if (distributedThrottleEnabled()) return;
  const key = lockoutKey(scope, email);
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || now > entry.resetAt) {
    failures.set(key, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailures(scope: LockoutScope, email: string) {
  if (distributedThrottleEnabled()) return;
  failures.delete(lockoutKey(scope, email));
}

function collapseWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

async function establishSession(email: string, name: string, next: string | null, sessionGeneration: number) {
  const role = deriveRole(email);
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

const registerSchema = z.object({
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

export async function register(_prev: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const raw = registerSchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
    inviteCode: formData.get("inviteCode") ?? "",
    next: formData.get("next") ?? "",
    studentId: formData.get("studentId") ?? "",
    gradeLevel: formData.get("gradeLevel") ?? "",
    asbPeriod: formData.get("asbPeriod") ?? "",
    officerScope: formData.get("officerScope") ?? "",
    officerRole: formData.get("officerRole") ?? "",
  });
  if (!raw.success) return { error: "Check your info and try again." };

  const name = collapseWhitespace(raw.data.name);
  const email = raw.data.email.trim().toLowerCase();
  const password = raw.data.password;
  const inviteCode = raw.data.inviteCode.trim();
  const next = raw.data.next || null;

  if (name.length < 2 || name.length > 80) {
    return { error: "Enter your full name (2-80 characters)." };
  }
  if (!isWellFormedEmail(email)) {
    return { error: "Enter a valid email." };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: "Password must be 8-128 characters." };
  }
  const requestHeaders = await headers();
  const registerThrottle = await beginLoginThrottle("register", email, requestHeaders);
  if (!registerThrottle.allowed) { emitOperationalEvent({ category: "auth", name: "throttle", outcome: "throttled", scope: "register", window_s: 900, limit: 10 }); return { error: THROTTLED_MESSAGE }; }

  // Registration has its own rate limit, so a roster can't be dialled through
  // quickly — and, because the bucket is separate from sign-in's, failing here
  // can never lock the real owner of the address out of signing in.
  if (underLockout("register", email)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  // Who this email is allowed to become. `deriveRole` is the single source of
  // truth — this branch only decides what proof each role has to show.
  // ADMIN_EMAILS first (Josh's address matches no district domain), then the
  // student subdomain, then any other adult @esuhsd.org address. Adults of
  // either kind must present the invite code; students must not need one.
  const role = deriveRole(email);
  const needsInviteCode = role === "admin" || role === "staff";

  if (needsInviteCode) {
    const setupCode = process.env.ADMIN_SETUP_CODE;
    if (!setupCode) {
      recordFailure("register", email);
      return { error: "Staff registration is turned off — ask Mr. Pham to set the invite code." };
    }
    // P0-2: the leaked sample code from .env.example's git history. If
    // production is still running it, refuse outright rather than letting
    // anyone who's read the public repo mint themselves a staff/admin
    // account — this is a fail-safe on top of rotating it, not instead of.
    if (process.env.NODE_ENV === "production" && KNOWN_LEAKED_SETUP_CODES.has(setupCode)) {
      recordFailure("register", email);
      return { error: "Staff registration is turned off — the invite code needs to be rotated first." };
    }
    if (!inviteCode) {
      recordFailure("register", email);
      return { error: "Staff accounts need the invite code from Mr. Pham." };
    }
    if (inviteCode !== setupCode) {
      recordFailure("register", email);
      return { error: "That invite code isn't right." };
    }
  } else if (!isStudentDomainEmail(email) && !isStaffDomainEmail(email)) {
    recordFailure("register", email);
    return { error: `Use your @${allowedStudentDomain()} school email.` };
  }

  // Student registration collects a profile the wizard built up (grade,
  // student ID, ASB period, officer seat). Staff/admin never see these
  // fields, so this whole block is skipped for them.
  let studentProfile: {
    gradeLevel: GradeLevel; studentId: string; asbPeriod: string;
    officerScope: OfficerScope; officerRole: OfficerRole | null;
  } | null = null;
  if (role === "student") {
    const studentId = raw.data.studentId.trim();
    const gradeLevelNum = Number(raw.data.gradeLevel);
    const asbPeriod = collapseWhitespace(raw.data.asbPeriod);
    const officerScope = raw.data.officerScope.trim();
    const officerRole = raw.data.officerRole.trim();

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

    studentProfile = {
      gradeLevel: gradeLevelNum as GradeLevel,
      studentId,
      asbPeriod,
      officerScope,
      officerRole: officerScope === "none" ? null : (officerRole as OfficerRole),
    };
  }

  // Uniqueness is decided by the write, not by a read-then-write: createAccount
  // is the only arbiter, so two simultaneous registrations can't both win.
  // Hashing first also costs the same whether or not the address is taken, so
  // there's no timing signal.
  //
  // KNOWN LIMITATION — registration still tells an attacker whether an address
  // is registered, because succeeding signs you in and failing doesn't, and no
  // wording can hide that difference. Closing it properly needs email
  // verification ("check your inbox" for both outcomes), and this school has no
  // transactional email set up — the same gap that makes password resets a
  // manual admin job. What we do instead: cap it at ten attempts per address
  // per fifteen minutes, in a bucket that is NOT shared with sign-in, so
  // probing is slow and can never lock the real owner out.
  // Split into two tries on purpose: a duplicate email and a profile-write
  // failure used to share one catch and one generic message, which made
  // them indistinguishable to the user. They need different handling —
  // a duplicate is the user's problem (go sign in), a profile-write failure
  // is ours (the account now exists; don't strand it).
  const passwordHash = await hashPassword(password);
  let newAccount: Awaited<ReturnType<typeof db.createAccount>>;
  try {
    newAccount = await db.createAccount({ email, name, passwordHash, role });
  } catch {
    recordFailure("register", email);
    emitOperationalEventForSubject({ category: "auth", name: "register_failure", outcome: "failed", reason: "provider_failure" }, email);
    return { error: "This email is already registered. Switch to the Sign in tab to sign in." };
  }

  if (studentProfile) {
    try {
      await db.setStudentProfile({ email, name, actor: email, ...studentProfile });
    } catch (e) {
      // The account row now exists with no profile attached. Reporting this
      // as a failure would be a dead end: every retry would fail forever on
      // the uniqueness constraint we just satisfied. Instead, sign the user
      // in now — establishSession finds the missing profile and redirects to
      // /welcome, the route that exists precisely to collect it.
      emitOperationalEventForSubject({ category: "db", name: "operation_failure", outcome: "failed", operation: "student_profile_create", error_class: normalizeOperationalError(e) }, email);
      await resetLoginThrottlePair("register", email, requestHeaders);
      clearFailures("register", email);
      await establishSession(email, name, next, newAccount.sessionGeneration);
    }
  }

  await resetLoginThrottlePair("register", email, requestHeaders);
  clearFailures("register", email);
  await establishSession(email, name, next, newAccount.sessionGeneration);
}

const signInSchema = z.object({
  email: stringField,
  password: stringField,
  next: stringField,
});

export async function signIn(_prev: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const raw = signInSchema.safeParse({
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
    next: formData.get("next") ?? "",
  });
  if (!raw.success) return { error: "Enter your email and password." };

  const email = raw.data.email.trim().toLowerCase();
  const password = raw.data.password;
  const next = raw.data.next || null;
  const genericError = { error: "Incorrect email or password." };

  if (!isWellFormedEmail(email) || !password || password.length > 128) return genericError;
  const requestHeaders = await headers();
  const signinThrottle = await beginLoginThrottle("signin", email, requestHeaders);
  if (!signinThrottle.allowed) { emitOperationalEvent({ category: "auth", name: "throttle", outcome: "throttled", scope: "signin", window_s: 900, limit: 10 }); return { error: THROTTLED_MESSAGE }; }
  if (underLockout("signin", email)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  const account = await db.getAccount(email);
  // Always run scrypt, even when the account doesn't exist, so response
  // time can't be used to enumerate registered emails.
  const passwordOk = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !passwordOk) {
    recordFailure("signin", email);
    return genericError;
  }
  // Checked after the password, not before — the account already proved it
  // owns the credentials, so a specific reason here isn't an enumeration
  // risk. Not a lockout-tracked failure either: this isn't a bad password,
  // and a since-reactivated staffer shouldn't be rate-limited by attempts
  // made while still deactivated.
  if (account.status !== "active") {
    return { error: "This account has been deactivated. Contact ASB staff." };
  }
  await resetLoginThrottlePair("signin", email, requestHeaders);
  clearFailures("signin", email);

  await establishSession(account.email, account.name, next, account.sessionGeneration);
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
