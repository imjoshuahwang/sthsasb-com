"use server";

// Two ways in — see src/lib/auth/index.ts for the contract this implements:
//   student — email + the password they created (verifyPassword)
//   staff   — email + the shared staff code (checkStaffCode), account
//             auto-provisioned on first sign-in
// Every action re-checks whatever it needs itself; nothing here trusts a
// role, session, or cookie value handed to it by the caller.

import { cookies } from "next/headers";
import { SESSION_COOKIE, looksLikeStaffEmail, signSession } from "@/lib/auth";
import { checkStaffCode, hashPassword, verifyPassword } from "@/lib/auth/passwords";
import { db } from "@/lib/data";
import { staffLoginSchema, studentLoginSchema, type ActionResult } from "./validation";

/** Only ever redirect to a path within this app. */
function safeNext(next: string | undefined, fallback: string): string {
  return next && next.startsWith("/") ? next : fallback;
}

async function setSessionCookie(email: string) {
  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(email), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });
}

export async function studentLoginAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = studentLoginSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }
  const email = parsed.data.email.trim().toLowerCase();
  const { password, next } = parsed.data;

  if (looksLikeStaffEmail(email)) {
    return { ok: false, error: "That looks like a staff email — use the “I'm staff” option instead." };
  }

  const account = await db.getAccount(email);
  if (!account || account.role !== "student") {
    return { ok: false, error: "We couldn't find a student account for that email." };
  }
  if (!verifyPassword(password, account.passwordHash)) {
    return { ok: false, error: "That password doesn't match our records." };
  }

  await setSessionCookie(email);
  await db.updateAccount(email, { lastLoginAt: new Date().toISOString() }).catch(() => {});

  const redirectTo = account.mustChangePassword ? "/account/password" : safeNext(next, "/me");
  return { ok: true, data: { redirectTo } };
}

export async function staffLoginAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = staffLoginSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }
  const email = parsed.data.email.trim().toLowerCase();
  const { name, code, next } = parsed.data;

  if (!looksLikeStaffEmail(email)) {
    return {
      ok: false,
      error: "Staff sign-in needs an @esuhsd.org email. Students should use the “I'm a student” option.",
    };
  }
  if (!checkStaffCode(code)) {
    return { ok: false, error: "That staff code isn't right." };
  }

  let account = await db.getAccount(email);
  if (!account) {
    account = await db.createAccount({
      email,
      name: name.trim(),
      role: "staff",
      passwordHash: hashPassword(code),
    });
  }

  await setSessionCookie(email);
  await db.updateAccount(email, { lastLoginAt: new Date().toISOString() }).catch(() => {});

  return { ok: true, data: { redirectTo: safeNext(next, "/admin") } };
}

export async function signOutAction(): Promise<ActionResult> {
  const jar = await cookies();
  jar.delete(SESSION_COOKIE);
  return { ok: true, data: undefined };
}
