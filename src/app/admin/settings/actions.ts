"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { ActionError, requireAdmin, staffAction, type ActionResult } from "@/lib/actions";
import { revalidateFor } from "../revalidate";

const emailSchema = z.string().trim().toLowerCase().email();

/** Approve (active) or reject (deleted, so it stays reversible) a pending staff account. */
async function decide(email: string, status: "active" | "deleted", fallback: string): Promise<ActionResult> {
  return staffAction(fallback, async (session) => {
    const normalized = emailSchema.parse(email);
    const account = await db.getAccount(normalized);
    if (!account || account.role !== "staff" || account.status !== "pending") {
      throw new ActionError("That account isn't waiting for approval.");
    }
    await db.setAccountStatus({ email: normalized, status, actor: session.email });
    revalidateFor("admin");
  }, { guard: () => requireAdmin("Only an ASB admin can approve staff.") });
}

export async function approveStaffAction(email: string): Promise<ActionResult> {
  return decide(email, "active", "Couldn't approve that account.");
}
export async function rejectStaffAction(email: string): Promise<ActionResult> {
  return decide(email, "deleted", "Couldn't reject that account.");
}

const rosterRowsSchema = z.object({
  rows: z.array(z.object({
    email: z.string(), studentId: z.string(), firstName: z.string(), lastName: z.string(),
    preferredName: z.string().optional(), gradeLevel: z.number(),
  })).max(5000, "That roster is too large."),
  fileName: z.string().max(200),
  hash: z.string().nullish(),
});

async function rosterBatch(input: unknown, dryRun: boolean, fallback: string) {
  return staffAction(fallback, async (session) => {
    const { rows, fileName, hash } = rosterRowsSchema.parse(input);
    const diff = await db.upsertRosterBatch({ rows, dryRun, actor: session.email, fileName, diffHash: hash });
    if (!dryRun) revalidateFor("admin");
    return diff;
  });
}

/** Dry run: writes nothing. */
export async function previewRosterAction(input: unknown) {
  return rosterBatch(input, true, "Couldn't preview that roster.");
}
/** Commit: needs the hash from the matching preview. */
export async function commitRosterAction(input: unknown) {
  return rosterBatch(input, false, "Couldn't import that roster.");
}
