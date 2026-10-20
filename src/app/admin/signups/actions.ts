"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicBoards, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { revalidateAdminReads } from "@/lib/data/admin-cache";

const noteSchema = z.string().trim().min(1, "Add a note so the student knows why this changed.");

export async function setAttendanceAction(
  signupId: string,
  attended: boolean,
): Promise<ActionResult> {
  return staffAction("Failed to update attendance.", async (session) => {
    await db.setAttendance({ signupId, attended, actor: session.email });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/hours");
    revalidatePath("/admin/audit");
    // Attendance drives hours, the staffing triage counts, and the audit trail.
    revalidateAdminReads();
    revalidatePublicBoards();
  });
}

export async function removeSignupAction(
  signupId: string,
  reason: string,
  studentMessage: string,
): Promise<ActionResult> {
  return staffAction("Failed to remove signup.", async (session) => {
    const note = noteSchema.parse(studentMessage);
    await db.cancelSignup({ signupId, actor: session.email, asAdmin: true, reason, studentMessage: note });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/students");
    revalidatePath("/admin/audit");
    revalidatePath("/");
    revalidateAdminReads();
    revalidatePublicOpportunities();
  });
}
