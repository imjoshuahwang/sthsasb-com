"use server";

// Students create their own account here. The roster is pre-seeded with 77
// real students who already have accounts, so "email already exists" is a
// normal, expected outcome — not an error page. See validation.ts for the
// "exists" code the UI keys off of to show a friendly sign-in/reset prompt.

import { cookies } from "next/headers";
import { SESSION_COOKIE, allowedStudentDomain, signSession } from "@/lib/auth";
import { hashPassword } from "@/lib/auth/passwords";
import { db } from "@/lib/data";
import { signupSchema, type ActionResult } from "./validation";

function safeNext(next: string | undefined, fallback: string): string {
  return next && next.startsWith("/") ? next : fallback;
}

export async function signupAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }
  const email = parsed.data.email.trim().toLowerCase();
  const name = parsed.data.name.trim();
  const domain = allowedStudentDomain();

  if (!email.endsWith(`@${domain}`)) {
    return {
      ok: false,
      error: `Students sign up with a @${domain} email. Staff should use the “I'm staff” option on the sign-in page instead.`,
    };
  }

  let account;
  try {
    account = await db.createAccount({
      email,
      name,
      role: "student",
      passwordHash: hashPassword(parsed.data.password),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : "Couldn't create your account.";
    if (message.toLowerCase().includes("already exists")) {
      return {
        ok: false,
        code: "exists",
        error: "You already have an account — sign in, or reset your password if you forgot it.",
      };
    }
    return { ok: false, error: message };
  }

  const jar = await cookies();
  jar.set(SESSION_COOKIE, signSession(account.email), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  return { ok: true, data: { redirectTo: safeNext(parsed.data.next, "/me") } };
}
