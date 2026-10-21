"use server";

import { db } from "@/lib/data";
import { publicActionError } from "@/lib/data/errors";
import { ActionError, requireAdmin, staffAction, type ActionResult } from "@/lib/actions";
import { hashPassword } from "@/lib/auth/password";
import type { HoursEntry } from "@/lib/types";
import { dedupeBulkStudents } from "@/lib/bulk-hours";
import { revalidateFor } from "../revalidate";

export async function adjustHoursAction(
  studentEmail: string,
  studentName: string,
  hours: number,
  note: string,
): Promise<ActionResult<HoursEntry>> {
  return staffAction("Failed to adjust hours.", async (session) => {
    if (!Number.isFinite(hours) || hours === 0) {
      throw new ActionError("Enter a non-zero number of hours.");
    }
    const entry = await db.adjustHours({
      studentEmail: studentEmail.trim().toLowerCase(),
      studentName,
      hours,
      note: note.trim() || undefined,
      actor: session.email,
    });
    revalidateFor("hours");
    return entry;
  });
}

export interface BulkAdjustSummary {
  successCount: number;
  /** Who did not get the hours, so the UI can name them and offer a retry. */
  failed: { email: string; name: string; error: string }[];
}

/** Same rule as a single adjustment, applied to a batch. Each student is
 *  written independently so one bad row (e.g. a stale email) can't sink the
 *  rest of the selection — the caller gets back who succeeded and who didn't
 *  instead of an all-or-nothing failure. */
export async function bulkAdjustHoursAction(
  selection: { email: string; name: string }[],
  hours: number,
  note: string,
): Promise<ActionResult<BulkAdjustSummary>> {
  return staffAction("Failed to adjust hours.", async (session) => {
    // One row per student: a duplicated email must not award hours twice.
    const students = dedupeBulkStudents(selection);
    if (!Number.isFinite(hours) || hours === 0) {
      throw new ActionError("Enter a non-zero number of hours.");
    }
    if (students.length === 0) throw new ActionError("Select at least one student.");
    if (students.length > 500) throw new ActionError("Select 500 students or fewer at a time.");
    const trimmedNote = note.trim() || undefined;
    const failed: BulkAdjustSummary["failed"] = [];
    let successCount = 0;
    for (const student of students) {
      try {
        await db.adjustHours({
          studentEmail: student.email,
          studentName: student.name,
          hours,
          note: trimmedNote,
          actor: session.email,
        });
        successCount++;
      } catch (e) {
        failed.push({ email: student.email, name: student.name, error: publicActionError(e, "Failed.") });
      }
    }
    revalidateFor("hours");
    return { successCount, failed };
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
