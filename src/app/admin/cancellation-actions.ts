"use server";

import { requireStaff } from "@/lib/actions";
import { db } from "@/lib/data";

export async function markCancellationsSeen(at: string): Promise<void> {
  const session = await requireStaff();
  const parsed = Date.parse(at);
  if (!Number.isFinite(parsed) || parsed > Date.now()) throw new Error("Invalid cancellation cursor.");
  await db.markCancellationFeedSeen(session.email, at);
}
