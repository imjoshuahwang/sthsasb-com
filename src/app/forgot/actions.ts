"use server";

// Logs a reset request for Mr. Pham to approve on the admin dashboard.
// Nothing here emails anyone — createResetRequest is idempotent (repeat
// requests return the existing pending one), so this is safe to resubmit.

import { db } from "@/lib/data";
import { forgotSchema, type ActionResult } from "./validation";

export async function requestResetAction(input: unknown): Promise<ActionResult> {
  const parsed = forgotSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check your details and try again." };
  }
  const email = parsed.data.email.trim().toLowerCase();
  const name = parsed.data.name.trim();

  try {
    await db.createResetRequest({ email, name });
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't submit your request." };
  }
}
