"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { clearLoginThrottleForSupport } from "@/lib/auth/throttle";
import { verifyPassword, DUMMY_HASH } from "@/lib/auth/password";
import { db } from "@/lib/data";
import { publicActionError } from "@/lib/data/errors";
import { revalidateAdminReads } from "@/lib/data/admin-cache";
import { revalidatePublicLeaderboard } from "@/lib/data/public-cache";
import type { ActionResult } from "@/app/admin/actions";
import { isValidStudentId } from "@/lib/students";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, GRADE_LEVELS, OFFICER_ROLES,
  type GradeLevel, type OfficerRole, type OfficerScope,
} from "@/lib/types";

/** Student records are an operational staff surface; the acting staff member
 * is still logged on every mutation, and destructive account changes retain
 * their password confirmation. */
async function requireStaff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Only ASB staff can change student records.");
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
  revalidatePath("/");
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
    const session = await requireStaff();
    const normalized = email.trim().toLowerCase();
    await db.setAccountStatus({ email: normalized, status: "deactivated", actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to deactivate account.") };
  }
}

/** Undoes a reversible account-status change. Always password-gated — letting
 *  a removed account back in is exactly as sensitive as removing it was. */
export async function restoreStudentAction(email: string, password: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await confirmOwnPassword(session.email, password);
    const normalized = email.trim().toLowerCase();
    await db.setAccountStatus({ email: normalized, status: "active", actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to restore account.") };
  }
}

/** Permanent deletion for a mistaken registration. The browser disables the
 *  button until the name matches, but this repeats the check against the
 *  current account name so a crafted server-action request cannot bypass it. */
export async function permanentlyDeleteStudentAction(email: string, confirmedName: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const normalized = email.trim().toLowerCase();
    const account = await db.getAccount(normalized);
    if (!account) return { ok: false, error: "No account found for that student." };
    const normalizedConfirmation = confirmedName.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    const normalizedName = account.name.trim().replace(/\s+/g, " ").toLocaleLowerCase();
    if (!normalizedConfirmation || normalizedConfirmation !== normalizedName) {
      return { ok: false, error: "Type the student's current name exactly to confirm deletion." };
    }
    await db.permanentlyDeleteStudent({ email: normalized, actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to permanently delete student.") };
  }
}

export async function renameStudentAction(email: string, name: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const trimmed = name.trim();
    if (!trimmed) return { ok: false, error: "Enter a name." };
    const normalized = email.trim().toLowerCase();
    await db.setAccountName({ email: normalized, name: trimmed, actor: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to rename student.") };
  }
}

/** Returns the new, normalized email on success so the caller can navigate
 *  the browser to the student's new URL — the old one 404s once this runs. */
export async function changeStudentEmailAction(oldEmail: string, newEmail: string): Promise<ActionResult<{ email: string }>> {
  try {
    const session = await requireStaff();
    const to = newEmail.trim().toLowerCase();
    if (!to.includes("@")) return { ok: false, error: "Enter a valid email." };
    const from = oldEmail.trim().toLowerCase();
    await db.renameStudentEmail({ oldEmail: from, newEmail: to, actor: session.email });
    revalidateStudentSurfaces(from);
    revalidateStudentSurfaces(to);
    return { ok: true, data: { email: to } };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to change email.") };
  }
}

export async function saveStudentProfileAction(input: {
  email: string; name: string; gradeLevel: number | null; studentId: string | null;
  asbPeriod: string | null; officerScope: OfficerScope; officerRole: OfficerRole | null;
}): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const gradeLevel = input.gradeLevel;
    const studentId = input.studentId?.trim() || null;
    const asbPeriod = input.asbPeriod?.trim().replace(/\s+/g, " ") || null;
    if (gradeLevel !== null && !GRADE_LEVELS.includes(gradeLevel as GradeLevel)) {
      return { ok: false, error: "Choose a valid grade." };
    }
    if (studentId && !isValidStudentId(studentId)) {
      return { ok: false, error: "Student ID must be 8 digits." };
    }
    if (!["none", "class", "exec_board"].includes(input.officerScope)) {
      return { ok: false, error: "Choose a valid officer setting." };
    }
    const allowed = input.officerScope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;
    if (input.officerScope !== "none" && (!input.officerRole || !OFFICER_ROLES.includes(input.officerRole) || !allowed.includes(input.officerRole))) {
      return { ok: false, error: "Choose an officer role for this student." };
    }
    const email = input.email.trim().toLowerCase();
    await db.setStudentProfile({
      email, name: input.name.trim(), gradeLevel: gradeLevel as GradeLevel | null, studentId, asbPeriod,
      officerScope: input.officerScope, officerRole: input.officerScope === "none" ? null : input.officerRole,
      actor: session.email,
    });
    revalidateStudentSurfaces(email);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to save student settings.") };
  }
}

export async function sendStudentNoteAction(email: string, body: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const note = body.trim();
    if (!note) return { ok: false, error: "Write a note before sending it." };
    const normalized = email.trim().toLowerCase();
    await db.sendStudentMessage({ studentEmail: normalized, body: note, author: session.email });
    revalidateStudentSurfaces(normalized);
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Failed to send note.") };
  }
}

/** Staff-only, password-confirmed support remedy. It deliberately returns the
 * same result whether or not a bucket existed and never returns a target key. */
export async function clearLoginThrottleSupportAction(email: string, password: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await confirmOwnPassword(session.email, password);
    const normalized = email.trim().toLowerCase();
    if (!normalized.includes("@")) return { ok: false, error: "Unable to clear the temporary login throttle." };
    const [signin, register] = await Promise.all([
      clearLoginThrottleForSupport("signin", normalized),
      clearLoginThrottleForSupport("register", normalized),
    ]);
    if (!signin || !register) return { ok: false, error: "Unable to clear the temporary login throttle." };
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Unable to clear the temporary login throttle." };
  }
}
