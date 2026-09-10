"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { publicActionError } from "@/lib/data/errors";
import { revalidatePublicBoards, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { revalidateAdminReads } from "@/lib/data/admin-cache";
import type { ActionResult } from "@/app/admin/actions";

async function requireStaff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Not signed in as ASB staff.");
  return session;
}

export async function setAttendanceAction(
  signupId: string,
  attended: boolean,
): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await db.setAttendance({ signupId, attended, actor: session.email });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    // Attendance drives hours, the staffing triage counts, and the audit trail.
    revalidateAdminReads();
    revalidatePublicBoards();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to update attendance.") };
  }
}

export async function removeSignupAction(
  signupId: string,
  reason: string,
  studentMessage: string,
): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const note = studentMessage.trim();
    if (!note) return { ok: false, error: "Add a note so the student knows why this changed." };
    await db.cancelSignup({ signupId, actor: session.email, asAdmin: true, reason, studentMessage: note });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/students");
    revalidatePath("/admin/audit");
    revalidatePath("/");
    revalidateAdminReads();
    revalidatePublicOpportunities();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to remove signup.") };
  }
}
