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

export const approveStaffAction = (email: string) => decide(email, "active", "Couldn't approve that account.");
export const rejectStaffAction = (email: string) => decide(email, "deleted", "Couldn't reject that account.");
