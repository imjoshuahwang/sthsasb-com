"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { revalidatePublicLeaderboard } from "@/lib/data/public-cache";
import { revalidateAdminAudit, revalidateAdminRoster } from "@/lib/data/admin-cache";
import { hashPassword } from "@/lib/auth/password";
import type { ActionResult } from "@/app/admin/actions";
import type { HoursEntry } from "@/lib/types";

/** Granting hours is ordinary ASB work — any staff member may do it. */
async function requireStaff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Not signed in as ASB staff.");
  return session;
}

/** Setting someone else's password is super-admin only: staff must not be
 *  able to hand themselves a login for an admin account. */
async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Only an ASB admin can reset passwords.");
  return session;
}

export async function adjustHoursAction(
  studentEmail: string,
  studentName: string,
  hours: number,
  note: string,
): Promise<ActionResult<HoursEntry>> {
  try {
    const session = await requireStaff();
    if (!Number.isFinite(hours) || hours === 0) {
      return { ok: false, error: "Enter a non-zero number of hours." };
    }
    const entry = await db.adjustHours({
      studentEmail,
      studentName,
      hours,
      note: note.trim() || undefined,
      actor: session.email,
    });
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    revalidateAdminRoster();
    revalidateAdminAudit();
    revalidatePublicLeaderboard();
    return { ok: true, data: entry };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to adjust hours." };
  }
}

// Pham's no-email-infra mitigation: there's no self-serve password reset
// yet (see the deferred list), so a locked-out student has an admin set a
// new password by hand and relay it to them directly.
export async function resetPasswordAction(
  email: string,
  newPassword: string,
): Promise<ActionResult<void>> {
  try {
    const session = await requireAdmin();
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) return { ok: false, error: "Enter a valid email." };
    if (newPassword.length < 8 || newPassword.length > 128) {
      return { ok: false, error: "Password must be 8-128 characters." };
    }
    const passwordHash = await hashPassword(newPassword);
    await db.setAccountPassword({ email: normalized, passwordHash, actor: session.email });
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    revalidateAdminAudit();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to reset password." };
  }
}
