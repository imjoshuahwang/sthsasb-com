"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { db } from "@/lib/data";
import { revalidateAdminReads } from "@/lib/data/admin-cache";
import { revalidatePublicLeaderboard } from "@/lib/data/public-cache";
import type { ActionResult } from "@/app/admin/actions";

/** Every account-status change is admin-only, same gate as PasswordResetCard
 *  — a staff member would only see controls that always error. */
async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Only an ASB admin can change account status.");
  return session;
}

/** Confirms the ACTING admin's own password — never the target student's.
 *  Same always-run-scrypt discipline as sign-in, so response time can't leak
 *  whether the password was close. */
async function confirmOwnPassword(email: string, password: string): Promise<void> {
  const account = await db.getAccount(email);
  const ok = await verifyPassword(password, account?.passwordHash ?? DUMMY_HASH);
  if (!account || !ok) throw new Error("Incorrect password.");
}

function revalidateStudentSurfaces(email: string) {
  revalidatePath("/admin/students");
  revalidatePath(`/admin/students/${encodeURIComponent(email)}`);
  revalidatePath("/admin/audit");
  revalidateAdminReads();
  revalidatePublicLeaderboard();
}

/** Lean on purpose — no password. Blocks sign-in and drops the student off
 *  active rosters/leaderboard; every signup, hours entry and audit row stays
 *  exactly as it was, which is what makes it safely reversible. */
export async function deactivateStudentAction(email: string): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    const normalized = email.trim().toLowerCase();
    await db.setAccountStatus({ email: normalized, status: "deactivated", actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to deactivate account." };
  }
}

/** A soft delete, not a row purge — same reason as deactivate, just a
 *  stronger word for the same mechanism, so "undo" (restoreStudentAction)
 *  can always bring it back. Requires the acting admin's own password. */
export async function deleteStudentAction(email: string, password: string): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await confirmOwnPassword(session.email, password);
    const normalized = email.trim().toLowerCase();
    await db.setAccountStatus({ email: normalized, status: "deleted", actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to delete account." };
  }
}

/** Undoes either deactivateStudentAction or deleteStudentAction. Always
 *  password-gated — letting a removed account back in is exactly as
 *  sensitive as removing it was, arguably more so. */
export async function restoreStudentAction(email: string, password: string): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await confirmOwnPassword(session.email, password);
    const normalized = email.trim().toLowerCase();
    await db.setAccountStatus({ email: normalized, status: "active", actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to restore account." };
  }
}
