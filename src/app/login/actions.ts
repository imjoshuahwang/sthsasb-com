"use server";

// Credential auth: register, signIn, signOut. Next's Server Actions already
// reject cross-origin form posts (built-in origin check), and the session
// cookie is SameSite=Lax, so no separate CSRF token is needed here.

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/lib/data";
import { ROSTER_MISSING_MESSAGE } from "@/lib/data/errors";
import { emitOperationalEvent, emitOperationalEventForSubject, normalizeOperationalError } from "@/lib/ops/events";
import { allowedStudentDomain, deriveRole, isWellFormedEmail } from "@/lib/auth";
import { SESSION_COOKIE, verifySessionCookie } from "@/lib/auth/session";
import { hashPassword, verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { beginLoginThrottle, resetLoginThrottlePair, resolveTrustedClientAddress, THROTTLED_MESSAGE } from "@/lib/auth/throttle";
import {
  checkInvite, clearFailures, collapseWhitespace, establishSession, isDuplicateAccountError, noRoleMessage, parseStudentProfile,
  THROTTLE_UNAVAILABLE_MESSAGE,
  recordFailure, registerSchema, signInSchema, underLockout, type StudentProfileInput,
} from "./auth-helpers";

type Throttle = Awaited<ReturnType<typeof beginLoginThrottle>>;
// A real limit hit reads "too many attempts"; a dead/misconfigured store must
// not masquerade as that, or users blame themselves for our outage.
function throttleError(scope: "signin" | "register", t: Throttle): { error: string } | undefined {
  if (t.allowed) return undefined;
  if (t.reason !== "limited") return { error: THROTTLE_UNAVAILABLE_MESSAGE };
  emitOperationalEvent({ category: "auth", name: "throttle", outcome: "throttled", scope, window_s: 900, limit: 10 });
  return { error: THROTTLED_MESSAGE };
}
const addressOf = (h: Headers) => resolveTrustedClientAddress(h) ?? "unknown";

const STUDENT_ID_RE = /^\d{8}$/;
const STUDENT_ID_MESSAGE = "Student ID must be 8 digits.";
const ROSTER_LOOKUP_MISS = "We could not find that ID. Check it, or ask your ASB advisor.";
const PENDING_MESSAGE = "Your staff account is awaiting approval. An ASB admin will approve it, then you can sign in.";

export type RosterLookup = { shortName: string; gradeLevel: number | null } | { error: string };

/** Sign-up step 2 (#162): the typed email and ID come back as "Maya T." and a grade,
 *  never the full name. Shares register's bucket so it can't be used to dial the roster. */
export async function lookupRoster(emailInput: string, studentIdInput: string): Promise<RosterLookup> {
  const email = String(emailInput ?? "").trim().toLowerCase();
  const studentId = String(studentIdInput ?? "").trim();
  if (!STUDENT_ID_RE.test(studentId)) return { error: STUDENT_ID_MESSAGE };
  if (!isWellFormedEmail(email) || deriveRole(email) !== "student") return { error: `Use your @${allowedStudentDomain()} school email.` };
  const requestHeaders = await headers();
  // Every lookup, hit or miss, spends the distributed register budget: varying
  // emails must not let anyone dial 8-digit IDs for names and grades.
  const throttleBlocked = throttleError("register", await beginLoginThrottle("register", email, requestHeaders));
  if (throttleBlocked) return throttleBlocked;
  const address = addressOf(requestHeaders);
  if (underLockout("register", email, address)) return { error: "Too many attempts. Try again in 15 minutes." };
  const identity = await db.rosterIdentity({ email, studentId });
  if (!identity) {
    recordFailure("register", email, address);
    return { error: ROSTER_LOOKUP_MISS };
  }
  return { shortName: identity.shortName, gradeLevel: identity.gradeLevel };
}

export type AuthActionState = { error: string } | undefined;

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

  let name = collapseWhitespace(raw.data.name);
  const email = raw.data.email.trim().toLowerCase();
  const password = raw.data.password;
  const inviteCode = raw.data.inviteCode.trim();
  const next = raw.data.next || null;

  if (!isWellFormedEmail(email)) {
    return { error: "Enter a valid email." };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: "Password must be 8-128 characters." };
  }
  const requestHeaders = await headers();
  const registerThrottle = await beginLoginThrottle("register", email, requestHeaders);
  const registerBlocked = throttleError("register", registerThrottle);
  if (registerBlocked) return registerBlocked;
  const address = addressOf(requestHeaders);

  // Registration has its own rate limit, so a roster can't be dialled through
  // quickly — and, because the bucket is separate from sign-in's, failing here
  // can never lock the real owner of the address out of signing in.
  if (underLockout("register", email, address)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  const role = deriveRole(email);
  if (!role) {
    recordFailure("register", email, address);
    return { error: `Use your @${allowedStudentDomain()} school email.` };
  }
  const inviteError = checkInvite(email, address, inviteCode, role === "admin" || role === "staff");
  if (inviteError) return { error: inviteError };

  let studentProfile: StudentProfileInput | null = null;
  if (role === "student") {
    const studentId = raw.data.studentId.trim();
    if (!STUDENT_ID_RE.test(studentId)) return { error: STUDENT_ID_MESSAGE };
    // School email proof (#102): the email and student ID must both match a
    // roster row an admin imported. One generic message, so a wrong ID and a
    // missing person look the same.
    if (!(await db.matchRoster({ email, studentId }))) {
      recordFailure("register", email, address);
      return { error: "We couldn't find you on the ASB roster. Check your school email and student ID, or ask ASB staff to add you." };
    }
    // The account links to the roster row (#162): its name and grade win over anything typed.
    const identity = await db.rosterIdentity({ email, studentId });
    if (identity?.fullName) name = collapseWhitespace(identity.fullName);
    const parsed = parseStudentProfile({ ...raw.data, gradeLevel: identity?.gradeLevel ? String(identity.gradeLevel) : raw.data.gradeLevel });
    if ("error" in parsed) return { error: parsed.error };
    studentProfile = parsed.profile;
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
  if (name.length < 2 || name.length > 80) {
    return { error: "Enter your full name (2-80 characters)." };
  }
  const passwordHash = await hashPassword(password);
  let newAccount: Awaited<ReturnType<typeof db.createAccount>>;
  try {
    newAccount = await db.createAccount({ email, name, passwordHash, role });
  } catch (e) {
    recordFailure("register", email, address);
    const duplicate = isDuplicateAccountError(e);
    emitOperationalEventForSubject({ category: "auth", name: "register_failure", outcome: "failed", reason: duplicate ? "duplicate" : "provider_failure" }, email);
    return duplicate
      ? { error: "This email is already registered. Switch to the Sign in tab to sign in." }
      : { error: "We couldn't create your account. Please try again in a moment." };
  }

  // New staff wait for an admin to approve them; no session until then.
  if (newAccount.status === "pending") {
    await resetLoginThrottlePair("register", email, requestHeaders);
    clearFailures("register", email, address);
    return { error: PENDING_MESSAGE };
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
      clearFailures("register", email, address);
      await establishSession(newAccount.email, newAccount.name, role, next, newAccount.sessionGeneration);
    }
  }

  await resetLoginThrottlePair("register", email, requestHeaders);
  clearFailures("register", email, address);
  await establishSession(newAccount.email, newAccount.name, role, next, newAccount.sessionGeneration);
}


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

  if (!isWellFormedEmail(email) || !password || password.length > 128) {
    emitOperationalEvent({ category: "auth", name: "signin_failure", outcome: "denied", reason: "validation" });
    return genericError;
  }
  const requestHeaders = await headers();
  const signinThrottle = await beginLoginThrottle("signin", email, requestHeaders);
  const signinBlocked = throttleError("signin", signinThrottle);
  if (signinBlocked) return signinBlocked;
  const address = addressOf(requestHeaders);
  if (underLockout("signin", email, address)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  const account = await db.getAccount(email);
  // Always run scrypt, even when the account doesn't exist, so response
  // time can't be used to enumerate registered emails.
  const passwordOk = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !passwordOk) {
    recordFailure("signin", email, address);
    emitOperationalEventForSubject({ category: "auth", name: "signin_failure", outcome: "denied", reason: "invalid_credentials" }, email);
    return genericError;
  }
  // Checked after the password, not before — the account already proved it
  // owns the credentials, so a specific reason here isn't an enumeration
  // risk. Not a lockout-tracked failure either: this isn't a bad password,
  // and a since-reactivated staffer shouldn't be rate-limited by attempts
  // made while still deactivated.
  if (account.status === "pending") return { error: PENDING_MESSAGE };
  if (account.status !== "active") {
    return { error: "This account has been deactivated. Contact ASB staff." };
  }
  // Fail closed: an account whose address is neither admin, student nor staff
  // (e.g. a pre-lockdown gmail signup) gets a reason, not a student session.
  const role = deriveRole(account.email);
  if (!role) return { error: noRoleMessage() };
  // 0030: student data hangs off a roster row. An account with none (e.g. a
  // pre-roster signup) would hit a raw FK error on its first write.
  if (role === "student" && !(await db.hasRosterRow(account.email))) {
    return { error: ROSTER_MISSING_MESSAGE };
  }
  await resetLoginThrottlePair("signin", email, requestHeaders);
  clearFailures("signin", email, address);

  await establishSession(account.email, account.name, role, next, account.sessionGeneration);
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  // Bump the generation so a copied/stolen cookie dies too, not just this one.
  const who = verifySessionCookie(jar.get(SESSION_COOKIE)?.value);
  if (who) {
    try { await db.bumpSessionGeneration(who.email); } catch { /* still sign this browser out */ }
  }
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
