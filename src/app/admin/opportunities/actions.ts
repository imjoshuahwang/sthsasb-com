"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicOpportunities } from "@/lib/data/public-cache";
import type { Opportunity } from "@/lib/types";
import { revalidateFor } from "../revalidate";

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  location: z.string().min(1).optional(),
  details: z.string().max(500).optional(),
  category: z.string().optional(),
  // min(1): an edit used to be able to drop a live
  // event to zero capacity, silently waitlisting everyone already signed up.
  capacity: z.number().int().min(1, "Capacity must be at least 1.").optional(),
  hoursValue: z.number().min(0).optional(),
  bonusHours: z.number().min(0, "Bonus hours can't be negative.").optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
  color: z.string().min(1).optional(),
});

export async function updateOpportunityAction(
  id: string,
  patch: Partial<Pick<Opportunity, "title" | "location" | "details" | "category" | "capacity" | "hoursValue" | "bonusHours" | "status" | "color">>
): Promise<ActionResult<Opportunity>> {
  return staffAction("Failed to update opportunity.", async (session) => {
    const parsed = patchSchema.parse(patch);
    const updated = await db.updateOpportunity(id, parsed, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return updated;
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
