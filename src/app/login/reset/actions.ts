"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isWellFormedEmail } from "@/lib/auth";
import { redeemResetCodeForStudent } from "@/lib/auth/reset-codes";
import { beginLoginThrottle, THROTTLED_MESSAGE } from "@/lib/auth/throttle";
import { publicActionError } from "@/lib/data/errors";

export type ResetState = { error: string } | undefined;

/** Email + 6-digit code + new password. Shares the sign-in throttle bucket so
 *  guessing codes is rate limited like guessing passwords (0024). */
export async function redeemResetCode(_prev: ResetState, formData: FormData): Promise<ResetState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const code = String(formData.get("code") ?? "");
  const newPassword = String(formData.get("password") ?? "");
  if (!isWellFormedEmail(email) || !code) return { error: "Enter your email and the 6-digit code." };
  const throttle = await beginLoginThrottle("signin", email, await headers());
  if (!throttle.allowed) return { error: THROTTLED_MESSAGE };
  try {
    await redeemResetCodeForStudent({ email, code, newPassword });
  } catch (e) {
    if (e instanceof RangeError) return { error: e.message };
    return { error: publicActionError(e, "Something went wrong. Try again.") };
  }
  redirect("/login");
}
