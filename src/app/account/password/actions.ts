"use server";

import { getSession } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/auth/passwords";
import { db } from "@/lib/data";
import { changePasswordSchema, type ActionResult } from "./validation";

export async function changePasswordAction(
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  // Re-checked here even though the page gates on session too — server
  // actions are a public POST endpoint regardless of which page called them.
  const session = await getSession();
  if (!session) {
    return { ok: false, error: "You're not signed in — sign in again to change your password." };
  }

  const parsed = changePasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }

  const account = await db.getAccount(session.email);
  if (!account) {
    return { ok: false, error: "We couldn't find your account." };
  }

  if (!account.mustChangePassword) {
    const current = parsed.data.currentPassword ?? "";
    if (!current || !verifyPassword(current, account.passwordHash)) {
      return { ok: false, error: "That current password doesn't match our records." };
    }
  }

  await db.updateAccount(account.email, {
    passwordHash: hashPassword(parsed.data.newPassword),
    mustChangePassword: false,
  });

  return { ok: true, data: { redirectTo: "/me" } };
}
