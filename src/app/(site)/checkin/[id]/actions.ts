"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { checkIn, type CheckinOutcome } from "@/lib/checkin";
import { getOrIssueDeviceId } from "@/lib/checkin/device-cookie";

/** Student scan: verifies the rotating code, marks attendance, refreshes /me and the staff roster. */
export async function checkInAction(opportunityId: string, token: string): Promise<CheckinOutcome> {
  const session = await getSession();
  const deviceId = await getOrIssueDeviceId();
  const outcome = await checkIn({ opportunityId, token, student: session ? { email: session.email } : null, deviceId });
  if (outcome.ok && !outcome.already) {
    revalidatePath("/me");
    revalidatePath("/admin/signups");
    revalidatePath("/admin/hours");
  }
  return outcome;
}
