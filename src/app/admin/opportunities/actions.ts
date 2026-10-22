"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { ActionError, staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicOpportunities } from "@/lib/data/public-cache";
import type { Opportunity, OpportunityStatus } from "@/lib/types";
import { revalidateFor } from "../revalidate";

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  location: z.string().min(1).optional(),
  category: z.string().optional(),
  // min(1), matching createSchema — an edit used to be able to drop a live
  // event to zero capacity, silently waitlisting everyone already signed up.
  capacity: z.number().int().min(1, "Capacity must be at least 1.").optional(),
  hoursValue: z.number().min(0).optional(),
  bonusHours: z.number().min(0, "Bonus hours can't be negative.").optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
  color: z.string().min(1).optional(),
});

export async function updateOpportunityAction(
  id: string,
  patch: Partial<Pick<Opportunity, "title" | "location" | "category" | "capacity" | "hoursValue" | "bonusHours" | "status" | "color">>
): Promise<ActionResult<Opportunity>> {
  return staffAction("Failed to update opportunity.", async (session) => {
    const parsed = patchSchema.parse(patch);
    const updated = await db.updateOpportunity(id, parsed, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return updated;
  });
}

const createSchema = z.object({
  title: z.string().min(1, "Title is required."),
  description: z.string().default(""),
  location: z.string().min(1, "Location is required."),
  category: z.string().default(""),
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
  return staffAction("Failed to create opportunity.", async (session) => {
    const parsed = createSchema.parse(input);
    const startsAtIso = new Date(parsed.startsAt).toISOString();
    const endsAtIso = new Date(parsed.endsAt).toISOString();
    if (new Date(endsAtIso) <= new Date(startsAtIso)) {
      throw new ActionError("End time must be after the start time.");
    }
    const created = await db.createOpportunity({
      title: parsed.title,
      description: parsed.description,
      location: parsed.location,
      category: parsed.category,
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
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return created;
  });
}

export async function archiveOpportunityAction(id: string): Promise<ActionResult> {
  return staffAction("Failed to archive opportunity.", async (session) => {
    await db.archiveOpportunity(id, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
  });
}

export async function deleteOpportunityAction(id: string): Promise<ActionResult> {
  return staffAction("Failed to delete opportunity.", async (session) => {
    await db.deleteOpportunity(id, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
  });
}
