"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicBoards, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { revalidateFor } from "../revalidate";

const noteSchema = z.string().trim().min(1, "Add a note so the student knows why this changed.");

export async function setAttendanceAction(
  signupId: string,
  attended: boolean,
): Promise<ActionResult> {
  return staffAction("Failed to update attendance.", async (session) => {
    await db.setAttendance({ signupId, attended, actor: session.email });
    // Attendance drives hours, the staffing triage counts, and the audit trail.
    revalidateFor("signups");
    revalidatePublicBoards();
  });
}

export async function setAttendanceManyAction(
  marks: { signupId: string; attended: boolean }[],
): Promise<ActionResult> {
  return staffAction("Failed to update attendance.", async (session) => {
    try {
      await db.setAttendanceMany({ marks, actor: session.email });
    } finally {
      // Partial application is possible, so refresh even on failure.
      revalidateFor("signups");
      revalidatePublicBoards();
    }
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
    revalidateFor("signups");
    revalidatePublicOpportunities();
  });
}
