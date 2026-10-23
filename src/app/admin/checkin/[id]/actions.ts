"use server";

import { requireStaff } from "@/lib/actions";
import { currentCheckinCode } from "@/lib/checkin";

export type CheckinCode = NonNullable<Awaited<ReturnType<typeof currentCheckinCode>>>;

/** Staff-only: the code to display now. Never callable by students. */
export async function refreshCheckinCodeAction(opportunityId: string): Promise<CheckinCode | null> {
  await requireStaff();
  return currentCheckinCode(opportunityId);
}
