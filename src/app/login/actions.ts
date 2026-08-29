"use server";

// Credential auth: register, signIn, signOut. Next's Server Actions already
// reject cross-origin form posts (built-in origin check), and the session
// cookie is SameSite=Lax, so no separate CSRF token is needed here.

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/data";
import { allowedStudentDomain, deriveRole, isStaffDomainEmail, isStudentDomainEmail } from "@/lib/auth";
import { mintSessionCookie, sessionCookieOptions, SESSION_COOKIE } from "@/lib/auth/session";
import { hashPassword, verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { resolveRedirect } from "@/lib/auth/redirect";

export type AuthActionState = { error: string } | undefined;

// In-memory per-email lockout. Resets on deploy/cold-start — acceptable for
// an MVP with one server instance; distributed rate limiting is deferred.
const MAX_ATTEMPTS = 10;
const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
const failures = new Map<string, { count: number; resetAt: number }>();

function underLockout(email: string): boolean {
  const entry = failures.get(email);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    failures.delete(email);
    return false;
  }
  return entry.count >= MAX_ATTEMPTS;
}

function recordFailure(email: string) {
  const now = Date.now();
  const entry = failures.get(email);
  if (!entry || now > entry.resetAt) {
    failures.set(email, { count: 1, resetAt: now + LOCKOUT_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

function clearFailures(email: string) {
  failures.delete(email);
}

function collapseWhitespace(s: string): string {
  return s.trim().replace(/\s+/g, " ");
}

async function establishSession(email: string, name: string, next: string | null) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, mintSessionCookie({ email, name }), sessionCookieOptions);
  redirect(resolveRedirect(next, deriveRole(email)));
}

const stringField = z.string().transform((s) => s ?? "");

const registerSchema = z.object({
  name: stringField,
  email: stringField,
  password: stringField,
  inviteCode: stringField,
  next: stringField,
});

export async function register(_prev: AuthActionState, formData: FormData): Promise<AuthActionState> {
  const raw = registerSchema.safeParse({
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    password: formData.get("password") ?? "",
    inviteCode: formData.get("inviteCode") ?? "",
    next: formData.get("next") ?? "",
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
  if (!email.includes("@") || email.length > 254) {
    return { error: "Enter a valid email." };
  }
  if (password.length < 8 || password.length > 128) {
    return { error: "Password must be 8-128 characters." };
  }

  // Registration is rate-limited on the same counter as sign-in so the
  // account-exists response below can't be dialled through a whole roster.
  if (underLockout(email)) {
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
      recordFailure(email);
      return { error: "Staff registration is turned off — ask Mr. Pham to set the invite code." };
    }
    if (!inviteCode) {
      recordFailure(email);
      return { error: "Staff accounts need the invite code from Mr. Pham." };
    }
    if (inviteCode !== setupCode) {
      recordFailure(email);
      return { error: "That invite code isn't right." };
    }
  } else if (!isStudentDomainEmail(email) && !isStaffDomainEmail(email)) {
    recordFailure(email);
    return { error: `Use your @${allowedStudentDomain()} school email.` };
  }

  // Hash before the existence check so a taken email and a free one cost the
  // same wall-clock time. The existence check itself is the DB's uniqueness
  // constraint, not a read-then-write — createAccount is the only arbiter, so
  // two simultaneous registrations can't both win.
  const passwordHash = await hashPassword(password);
  try {
    await db.createAccount({ email, name, passwordHash, role });
  } catch (e) {
    // Deliberately uniform: "already registered" and "write failed" produce
    // the same sentence, and the attempt burns a lockout slot, so this is not
    // a free oracle for "does joe@students.esuhsd.org have an account".
    recordFailure(email);
    console.error("register: createAccount failed", e);
    return { error: "Could not create that account. If you already have one, sign in instead." };
  }

  clearFailures(email);
  await establishSession(email, name, next);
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

  if (!email || !password) return genericError;
  if (underLockout(email)) {
    return { error: "Too many attempts. Try again in 15 minutes." };
  }

  const account = await db.getAccount(email);
  // Always run scrypt, even when the account doesn't exist, so response
  // time can't be used to enumerate registered emails.
  const passwordOk = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !passwordOk) {
    recordFailure(email);
    return genericError;
  }
  clearFailures(email);

  await establishSession(account.email, account.name, next);
}

export async function signOut(): Promise<void> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  redirect("/login");
}
