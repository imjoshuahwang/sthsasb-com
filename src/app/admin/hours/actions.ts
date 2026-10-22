"use server";

import { db } from "@/lib/data";
import { ActionError, requireAdmin, staffAction, type ActionResult } from "@/lib/actions";
import { hashPassword } from "@/lib/auth/password";
import type { HoursEntry } from "@/lib/types";
import { dedupeBulkStudents } from "@/lib/bulk-hours";
import { revalidateFor } from "../revalidate";

export async function adjustHoursAction(
  studentEmail: string,
  hours: number,
  note: string,
): Promise<ActionResult<HoursEntry>> {
  return staffAction("Failed to adjust hours.", async (session) => {
    if (!Number.isFinite(hours) || hours === 0) {
      throw new ActionError("Enter a non-zero number of hours.");
    }
    const entry = await db.adjustHours({
      studentEmail: studentEmail.trim().toLowerCase(),
      hours,
      note: note.trim() || undefined,
      actor: session.email,
    });
    revalidateFor("hours");
    return entry;
  });
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

// Pham's no-email-infra mitigation: there's no self-serve password reset
// yet (see the deferred list), so a locked-out student has an admin set a
// new password by hand and relay it to them directly.
export async function resetPasswordAction(
  email: string,
  newPassword: string,
): Promise<ActionResult<void>> {
  return staffAction(
    "Failed to reset password.",
    async (session) => {
      const normalized = email.trim().toLowerCase();
      if (!normalized.includes("@")) throw new ActionError("Enter a valid email.");
      if (newPassword.length < 8 || newPassword.length > 128) {
        throw new ActionError("Password must be 8-128 characters.");
      }
      const passwordHash = await hashPassword(newPassword);
      await db.setAccountPassword({ email: normalized, passwordHash, actor: session.email });
      revalidateFor("hours");
    },
    { guard: () => requireAdmin("Only an ASB admin can reset passwords.") },
  );
}
