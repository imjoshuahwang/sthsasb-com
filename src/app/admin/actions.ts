"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import type { Opportunity, OpportunityStatus } from "@/lib/types";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Not signed in as an admin.");
  return session;
}

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  location: z.string().min(1).optional(),
  capacity: z.number().int().min(0).optional(),
  hoursValue: z.number().min(0).optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
  color: z.string().min(1).optional(),
});

export async function updateOpportunityAction(
  id: string,
  patch: Partial<Pick<Opportunity, "title" | "location" | "capacity" | "hoursValue" | "status" | "color">>,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireAdmin();
    const parsed = patchSchema.parse(patch);
    const updated = await db.updateOpportunity(id, parsed, session.email);
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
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
  status: z.enum(["draft", "scheduled", "open"]),
  publishAt: z.string().nullable().optional(),
});

export async function createOpportunityAction(
  input: z.infer<typeof createSchema>,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireAdmin();
    const parsed = createSchema.parse(input);
    const startsAtIso = new Date(parsed.startsAt).toISOString();
    const endsAtIso = new Date(parsed.endsAt).toISOString();
    if (new Date(endsAtIso) <= new Date(startsAtIso)) {
      return { ok: false, error: "End time must be after the start time." };
    }
    const created = await db.createOpportunity({
      title: parsed.title,
      description: parsed.description,
      location: parsed.location,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      capacity: parsed.capacity,
      hoursValue: parsed.hoursValue,
      color: parsed.color,
      status: parsed.status as OpportunityStatus,
      publishAt: parsed.status === "scheduled" && parsed.publishAt
        ? new Date(parsed.publishAt).toISOString()
        : null,
      imageUrl: null,
      createdBy: session.email,
    });
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    return { ok: true, data: created };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to create opportunity." };
  }
}

export async function deleteOpportunityAction(id: string): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await db.deleteOpportunity(id, session.email);
    revalidatePath("/admin");
    revalidatePath("/admin/audit");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to delete opportunity." };
  }
}
