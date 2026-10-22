"use server";

import { db } from "@/lib/data";
import { ActionError, staffAction, type ActionResult } from "@/lib/actions";
import { issueResetCodeForStudent } from "@/lib/auth/reset-codes";
import type { HoursEntry } from "@/lib/types";
import { dedupeBulkStudents } from "@/lib/bulk-hours";
import { revalidateFor } from "../revalidate";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function adjustHoursAction(
  studentEmail: string,
  hours: number,
  note: string,
  batchId: string,
): Promise<ActionResult<HoursEntry>> {
  return staffAction("Failed to adjust hours.", async (session) => {
    // The client mints the id once per submit so a retried submit replays in SQL.
    if (!UUID_RE.test(batchId)) throw new ActionError("Missing batch.");
    if (!Number.isFinite(hours) || hours === 0) {
      throw new ActionError("Enter a non-zero number of hours.");
    }
    const entry = await db.adjustHours({
      studentEmail: studentEmail.trim().toLowerCase(),
      hours,
      note: note.trim() || undefined,
      actor: session.email,
      batchId,
    });
    revalidateFor("hours");
    return entry;
  });
}

export interface BulkAdjustSummary {
  batchId: string;
  successCount: number;
  /** A retried submit: nothing new was written; successCount is the original batch. */
  replayed: boolean;
}

/** One atomic RPC for the whole selection under a single batch id, so the
 *  batch can be undone as a unit. A rejection (e.g. someone off the roster)
 *  refuses everything and names who. */
export async function bulkAdjustHoursAction(
  batchId: string,
  selection: { email: string; name: string }[],
  hours: number,
  note: string,
): Promise<ActionResult<BulkAdjustSummary>> {
  return staffAction("Failed to adjust hours.", async (session) => {
    // The client mints the id once per confirm so a retried submit replays in SQL.
    if (!UUID_RE.test(batchId)) throw new ActionError("Missing batch.");
    // One row per student: a duplicated email must not award hours twice.
    const students = dedupeBulkStudents(selection);
    if (!Number.isFinite(hours) || hours === 0) {
      throw new ActionError("Enter a non-zero number of hours.");
    }
    if (students.length === 0) throw new ActionError("Select at least one student.");
    if (students.length > 500) throw new ActionError("Select 500 students or fewer at a time.");
    const res = await db.adjustHoursBulk({
      batchId,
      emails: students.map((student) => student.email),
      hours,
      note: note.trim() || undefined,
      actor: session.email,
    });
    revalidateFor("hours");
    return { batchId: res.batchId, successCount: res.entryCount, replayed: res.replayed };
  });
}

export async function undoHoursBatchAction(
  batchId: string,
): Promise<ActionResult<{ voided: number }>> {
  return staffAction("Failed to undo.", async (session) => {
    if (!batchId) throw new ActionError("Missing batch.");
    const res = await db.undoHoursBatch({ batchId, actor: session.email });
    revalidateFor("hours");
    return { voided: res.voided };
  });
}

/** Any approved staff can issue a one-time reset code for a student. The code
 *  is returned once, to be read to the student; only its HMAC is stored. */
export async function issueResetCodeAction(
  email: string,
): Promise<ActionResult<{ code: string; expiresAt: string }>> {
  return staffAction("Failed to issue a reset code.", async (session) => {
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) throw new ActionError("Enter a valid email.");
    const issued = await issueResetCodeForStudent({ email: normalized, actor: session.email });
    revalidateFor("hours");
    return issued;
  });
}
