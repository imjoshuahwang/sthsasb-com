"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireStaff } from "@/lib/auth";
import { db } from "@/lib/data";
import { MAX_OCCURRENCES, expandOccurrences } from "@/lib/recurrence";
import type { Opportunity, OpportunityStatus } from "@/lib/types";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

// Every /admin mutation gates on staff, not on the two hard-coded admin
// addresses: an advisor chaperoning a game has to be able to mark attendance,
// and the alternative is texting Mr. Pham a list of names — the workflow this
// site exists to delete. The guard itself lives in lib/auth so it isn't
// exported from a "use server" module, where it would become a callable
// server action.
const requireAdmin = requireStaff;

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
  // Repeat-weekly. One form, N opportunities: Mr. Pham's after-school help
  // runs three days a week for a semester, and filing that by hand is 45
  // identical forms nobody is going to fill in.
  repeatWeekdays: z.array(z.number().int().min(0).max(6)).optional(),
  repeatUntil: z.string().optional().nullable(),
});

export async function createOpportunityAction(
  input: z.infer<typeof createSchema>,
): Promise<ActionResult<Opportunity> & { count?: number }> {
  try {
    const session = await requireAdmin();
    const parsed = createSchema.parse(input);
    const startsAtIso = new Date(parsed.startsAt).toISOString();
    const endsAtIso = new Date(parsed.endsAt).toISOString();
    if (new Date(endsAtIso) <= new Date(startsAtIso)) {
      return { ok: false, error: "End time must be after the start time." };
    }
    const base = {
      title: parsed.title,
      description: parsed.description,
      location: parsed.location,
      capacity: parsed.capacity,
      hoursValue: parsed.hoursValue,
      color: parsed.color,
      status: parsed.status as OpportunityStatus,
      publishAt: parsed.status === "scheduled" && parsed.publishAt
        ? new Date(parsed.publishAt).toISOString()
        : null,
      imageUrl: null,
      createdBy: session.email,
    };

    const occurrences = expandOccurrences(
      startsAtIso,
      endsAtIso,
      parsed.repeatWeekdays ?? [],
      parsed.repeatUntil ?? null,
    );
    if (occurrences.length > MAX_OCCURRENCES) {
      return { ok: false, error: `That repeats ${occurrences.length} times. Shorten the end date — ${MAX_OCCURRENCES} is the cap.` };
    }

    let created = await db.createOpportunity({ ...base, startsAt: occurrences[0].startsAt, endsAt: occurrences[0].endsAt });
    for (const occ of occurrences.slice(1)) {
      created = await db.createOpportunity({ ...base, startsAt: occ.startsAt, endsAt: occ.endsAt });
    }

    revalidatePath("/admin");
    revalidatePath("/admin/opportunities");
    revalidatePath("/admin/calendar");
    revalidatePath("/");
    revalidatePath("/admin/audit");
    return { ok: true, data: created, count: occurrences.length };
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

