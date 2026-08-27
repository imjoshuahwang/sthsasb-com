"use server";

import { revalidatePath } from "next/cache";
import { addWeeks } from "date-fns";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { hashPassword, makeTempPassword } from "@/lib/auth/passwords";
import type { Opportunity, OpportunityStatus, PasswordResetRequest } from "@/lib/types";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Not signed in as an admin.");
  return session;
}

// "scheduled" stays in the enum so old rows still validate/round-trip, but
// nothing in the app ever offers it as a choice anymore (see status options
// in the grid + create dialog) — no code path ever published a "scheduled"
// opportunity, so it was a dead promise. Removed for today; see AGENT_NOTES.
const patchSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  location: z.string().min(1).optional(),
  startsAt: z.string().min(1).optional(),
  endsAt: z.string().min(1).optional(),
  capacity: z.number().int().min(1).optional(),
  hoursValue: z.number().min(0).optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
  color: z.string().min(1).optional(),
  imageUrl: z.string().trim().url().nullable().optional(),
});

export async function updateOpportunityAction(
  id: string,
  patch: Partial<
    Pick<
      Opportunity,
      | "title"
      | "description"
      | "location"
      | "startsAt"
      | "endsAt"
      | "capacity"
      | "hoursValue"
      | "status"
      | "color"
      | "imageUrl"
    >
  >,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireAdmin();
    const parsed = patchSchema.parse(patch);

    // startsAt/endsAt can arrive independently (the edit dialog always sends
    // both, but be defensive) — pull whichever side is missing from the
    // current row so the same "end after start" rule from create applies here.
    if (parsed.startsAt !== undefined || parsed.endsAt !== undefined) {
      const current = await db.getOpportunity(id);
      if (!current) return { ok: false, error: "Opportunity not found." };
      const startsAtIso = parsed.startsAt ? new Date(parsed.startsAt).toISOString() : current.startsAt;
      const endsAtIso = parsed.endsAt ? new Date(parsed.endsAt).toISOString() : current.endsAt;
      if (new Date(endsAtIso) <= new Date(startsAtIso)) {
        return { ok: false, error: "End time must be after the start time." };
      }
      parsed.startsAt = startsAtIso;
      parsed.endsAt = endsAtIso;
    }

    const updated = await db.updateOpportunity(id, parsed, session.email);
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    revalidatePath("/");
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to update opportunity." };
  }
}

const createSchema = z.object({
  title: z.string().min(1, "Title is required."),
  description: z.string().default(""),
  location: z.string().min(1, "Location is required."),
  startsAt: z.string().min(1, "Start date/time is required."),
  endsAt: z.string().min(1, "End date/time is required."),
  capacity: z.number().int().min(1, "Capacity must be at least 1."),
  hoursValue: z.number().min(0, "Hours value can't be negative."),
  color: z.string().min(1),
  status: z.enum(["draft", "open"]),
  // "Repeat weekly for N more weeks" — creates this event plus N more, each
  // shifted 7 days later, same time-of-day. Capped at 12 (a semester-ish run).
  repeatWeeks: z.number().int().min(0).max(12).default(0),
});

export async function createOpportunityAction(
  input: z.infer<typeof createSchema>,
): Promise<ActionResult<{ opportunity: Opportunity; totalCreated: number }>> {
  try {
    const session = await requireAdmin();
    const parsed = createSchema.parse(input);
    const startsAtBase = new Date(parsed.startsAt);
    const endsAtBase = new Date(parsed.endsAt);
    if (endsAtBase <= startsAtBase) {
      return { ok: false, error: "End time must be after the start time." };
    }
    const occurrences = parsed.repeatWeeks + 1;
    const created: Opportunity[] = [];
    for (let i = 0; i < occurrences; i++) {
      // addWeeks operates on local calendar fields, so 3pm stays 3pm across
      // week boundaries even when a DST change falls in between.
      const opp = await db.createOpportunity({
        title: parsed.title,
        description: parsed.description,
        location: parsed.location,
        startsAt: addWeeks(startsAtBase, i).toISOString(),
        endsAt: addWeeks(endsAtBase, i).toISOString(),
        capacity: parsed.capacity,
        hoursValue: parsed.hoursValue,
        color: parsed.color,
        status: parsed.status as OpportunityStatus,
        publishAt: null,
        imageUrl: null,
        createdBy: session.email,
      });
      created.push(opp);
    }
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    revalidatePath("/");
    return { ok: true, data: { opportunity: created[0], totalCreated: created.length } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to create opportunity." };
  }
}

export async function duplicateOpportunityAction(id: string): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireAdmin();
    const current = await db.getOpportunity(id);
    if (!current) return { ok: false, error: "Opportunity not found." };
    // Fewest-clicks path to "next week's shift": one click clones every
    // field, shifts both times 7 days later (same weekday, same time-of-day),
    // and drops it in as a draft so Pham reviews before it goes live.
    const created = await db.createOpportunity({
      title: current.title,
      description: current.description,
      location: current.location,
      startsAt: addWeeks(new Date(current.startsAt), 1).toISOString(),
      endsAt: addWeeks(new Date(current.endsAt), 1).toISOString(),
      capacity: current.capacity,
      hoursValue: current.hoursValue,
      color: current.color,
      status: "draft",
      publishAt: null,
      imageUrl: current.imageUrl ?? null,
      createdBy: session.email,
    });
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    revalidatePath("/");
    return { ok: true, data: created };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to duplicate opportunity." };
  }
}

export async function deleteOpportunityAction(id: string): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await db.deleteOpportunity(id, session.email);
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    revalidatePath("/");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to delete opportunity." };
  }
}

// --- Password reset approvals (the dashboard's headline feature) ----------
// Approve generates a short readable temp password, hashes it, stores the
// hash on the account (mustChangePassword flips true so the student is
// forced to pick their own next sign-in), and stashes the plaintext on the
// request record itself so it keeps showing up in "recently approved" even
// after Pham navigates away and comes back — he only has to read it aloud
// once, but he can look it up again if he gets interrupted.
export async function approveResetAction(id: string): Promise<ActionResult<PasswordResetRequest>> {
  try {
    const session = await requireAdmin();
    const tempPassword = makeTempPassword();
    const passwordHash = hashPassword(tempPassword);
    const updated = await db.decideResetRequest({
      id,
      approve: true,
      actor: session.email,
      tempPassword,
      passwordHash,
    });
    revalidatePath("/admin", "layout");
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to approve reset." };
  }
}

export async function denyResetAction(id: string): Promise<ActionResult<PasswordResetRequest>> {
  try {
    const session = await requireAdmin();
    const updated = await db.decideResetRequest({ id, approve: false, actor: session.email });
    revalidatePath("/admin", "layout");
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to deny reset." };
  }
}
