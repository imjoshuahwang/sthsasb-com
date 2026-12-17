"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import type { RosterMatch } from "@/lib/data/api/walkins";
import { actionErrorMessage, staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicBoards, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { revalidateFor } from "../revalidate";

const noteSchema = z.string().trim().min(1, "Add a note so the student knows why this changed.");

export async function setAttendanceAction(
  signupId: string,
  attended: boolean | null,
): Promise<ActionResult> {
  return staffAction("Failed to update attendance.", async (session) => {
    await db.setAttendance({ signupId, attended, actor: session.email });
    // Attendance drives hours, the staffing triage counts, and the audit trail.
    revalidateFor("signups");
    revalidatePublicBoards();
  });
}

export async function setAttendanceManyAction(
  marks: { signupId: string; attended: boolean | null }[],
): Promise<ActionResult<{ applied: number; error?: string }>> {
  return staffAction("Failed to update attendance.", async (session) => {
    const { applied, failure } = await db.setAttendanceMany({ marks, actor: session.email });
    // Partial application is possible, so refresh even on failure.
    revalidateFor("signups");
    revalidatePublicBoards();
    return { applied, error: failure ? actionErrorMessage(failure, "Failed to update attendance.") : undefined };
  });
}

const deviceReasonSchema = z.string().trim().min(1, "Add a reason for clearing this phone.");

/** Frees the phone that checked this student in (shared or dead phone); audited by the data layer. */
export async function clearCheckinDeviceAction(
  signupId: string,
  reason: string,
): Promise<ActionResult> {
  return staffAction("Failed to clear the phone.", async (session) => {
    const why = deviceReasonSchema.parse(reason);
    await db.clearCheckinDevice({ signupId, actor: session.email, reason: why });
    revalidateFor("signups");
  });
}

const walkInSchema = z.object({ opportunityId: z.string().min(1), studentEmail: z.string().trim().min(1) });

/** Roster search for the check-in box: name or ID, 3+ characters, up to 10 matches. */
export async function searchRosterAction(query: string): Promise<ActionResult<RosterMatch[]>> {
  return staffAction("Failed to search the roster.", async () => db.searchRoster(z.string().parse(query)));
}

/** Creates the signup if the student has none, then marks it attended. */
export async function addWalkInAction(
  opportunityId: string,
  studentEmail: string,
): Promise<ActionResult<{ created: boolean }>> {
  return staffAction("Failed to add the walk-in.", async (session) => {
    const input = walkInSchema.parse({ opportunityId, studentEmail });
    const { created } = await db.addWalkIn({ ...input, actor: session.email });
    revalidateFor("signups");
    revalidatePublicBoards();
    return { created };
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
