"use server";

// Server actions for the v2 operations domains — roster edits, staff hours,
// password resets, delegated tasks and group threads. Kept apart from
// ./actions.ts (opportunities) so the two data stores don't blur together.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { ops } from "@/lib/data/ops";
import { roundUpHours } from "@/lib/hours";
import type { ActionResult } from "@/app/admin/actions";
import type { AsbTask, MessageGroup, PasswordReset, StaffHoursEntry, StudentRecord } from "@/lib/types";

const studentPatch = z.object({
  name: z.string().min(2).optional(),
  grade: z.union([z.literal(9), z.literal(10), z.literal(11), z.literal(12)]).optional(),
  period: z.number().int().min(1).max(8).nullable().optional(),
  officerRole: z.string().nullable().optional(),
  officerClass: z.number().int().min(2020).max(2100).nullable().optional(),
  clubs: z.array(z.string()).optional(),
  notes: z.string().nullable().optional(),
});

export async function updateStudentAction(
  email: string,
  patch: z.infer<typeof studentPatch>,
): Promise<ActionResult<StudentRecord>> {
  try {
    await requireStaff();
    const parsed = studentPatch.parse(patch);
    const updated = ops.updateStudent(email, parsed as Partial<StudentRecord>);
    if (!updated) return { ok: false, error: "No roster record for that student." };
    revalidatePath("/admin/students");
    revalidatePath(`/admin/students/${encodeURIComponent(email)}`);
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save that." };
  }
}

/**
 * Staff hours are a flat count with a note — no semester goal, no leaderboard,
 * no progress bar. An adult chaperoning a game is not working toward a
 * graduation requirement, and modelling them the same way as students is how
 * you end up with a teacher on a student leaderboard.
 */
export async function addStaffHoursAction(
  staffEmail: string,
  staffName: string,
  hours: number,
  note: string,
): Promise<ActionResult<StaffHoursEntry>> {
  try {
    const session = await requireStaff();
    if (!staffEmail.includes("@")) return { ok: false, error: "Enter a valid email address." };
    if (staffName.trim().length < 2) return { ok: false, error: "Enter the staff member's name." };
    const rounded = roundUpHours(hours);
    if (!Number.isFinite(rounded) || rounded === 0) {
      return { ok: false, error: "Enter a non-zero number of hours (use a minus sign to subtract)." };
    }
    const entry = ops.addStaffHours({
      staffEmail: staffEmail.trim().toLowerCase(),
      staffName: staffName.trim(),
      hours: rounded,
      note: note.trim(),
      actor: session.email,
    });
    revalidatePath("/admin/hours");
    return { ok: true, data: entry };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't log those hours." };
  }
}

/**
 * Approve or deny a reset, and say something to the student while you're
 * there. The message is required on approval because "your password was
 * reset" without saying what to is a second support request.
 */
export async function decideResetAction(
  id: string,
  status: "approved" | "denied",
  message: string,
): Promise<ActionResult<PasswordReset>> {
  try {
    const session = await requireStaff();
    const text = message.trim();
    if (text.length < 3) return { ok: false, error: "Write the student a line — they need to know what happens next." };
    const updated = ops.decideReset({ id, status, actor: session.email, message: text });
    if (!updated) return { ok: false, error: "That request no longer exists." };

    // The decision lands in the student's own thread so it's somewhere they
    // will actually see it, rather than only in an admin table.
    const advisor = session.email;
    const existing = ops.listGroups().find((gr) => gr.kind === "dm" && gr.memberEmails.includes(updated.studentEmail));
    const group = existing ?? ops.createGroup({
      name: `${updated.studentName} ↔ ASB`, kind: "dm",
      memberEmails: [updated.studentEmail, advisor], createdBy: advisor,
    });
    ops.postMessage({
      groupId: group.id, authorEmail: advisor, authorName: session.name,
      body: `Password reset ${status}: ${text}`,
    });

    revalidatePath("/admin/resets");
    revalidatePath("/admin/messages");
    revalidatePath("/admin");
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't record that decision." };
  }
}

const taskInput = z.object({
  title: z.string().min(2, "Give it a title."),
  detail: z.string().default(""),
  dueOn: z.string().min(8, "Pick a day."),
  assigneeEmails: z.array(z.string()).default([]),
  opportunityId: z.string().nullable().optional(),
});

export async function createTaskAction(input: z.infer<typeof taskInput>): Promise<ActionResult<AsbTask>> {
  try {
    const session = await requireStaff();
    const parsed = taskInput.parse(input);
    const task = ops.createTask({
      title: parsed.title.trim(),
      detail: parsed.detail.trim(),
      dueOn: parsed.dueOn,
      assigneeEmails: parsed.assigneeEmails,
      groupId: null,
      status: parsed.assigneeEmails.length ? "offered" : "unassigned",
      createdBy: session.email,
      opportunityId: parsed.opportunityId ?? null,
    });
    revalidatePath("/admin/tasks");
    revalidatePath("/admin");
    revalidatePath("/dashboard");
    return { ok: true, data: task };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't create that task." };
  }
}

export async function completeTaskAction(id: string, done: boolean): Promise<ActionResult<AsbTask>> {
  try {
    const session = await requireStaff();
    const task = ops.completeTask({ id, actor: session.email, done });
    if (!task) return { ok: false, error: "That task no longer exists." };
    revalidatePath("/admin/tasks");
    revalidatePath("/admin");
    return { ok: true, data: task };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't update that task." };
  }
}

export async function createGroupAction(
  name: string,
  kind: MessageGroup["kind"],
  memberEmails: string[],
): Promise<ActionResult<MessageGroup>> {
  try {
    const session = await requireStaff();
    if (name.trim().length < 2) return { ok: false, error: "Name the group." };
    const members = [...new Set([...memberEmails.map((e) => e.trim().toLowerCase()).filter((e) => e.includes("@")), session.email])];
    if (members.length < 2) return { ok: false, error: "Add at least one other person." };
    const group = ops.createGroup({ name: name.trim(), kind, memberEmails: members, createdBy: session.email });
    revalidatePath("/admin/messages");
    return { ok: true, data: group };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't create that group." };
  }
}
