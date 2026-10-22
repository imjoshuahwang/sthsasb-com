import { createHmac, randomInt } from "node:crypto";
import { db } from "@/lib/data";
import { resetCodeRejected } from "@/lib/data/errors";
import { hashPassword } from "./password";

// Advisor-issued one-time reset codes (#160). The 6-digit code only ever exists
// here and on the advisor's screen; Postgres and the mock store see its HMAC.

const DEV_PEPPER = "dev-only-reset-code-pepper-not-for-production";

function pepper(): string {
  const value = process.env.RESET_CODE_PEPPER;
  if (value && value.length >= 32) return value;
  if (process.env.NODE_ENV === "production") throw new Error("RESET_CODE_PEPPER (32+ chars) is not set.");
  return DEV_PEPPER;
}

export const generateResetCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** HMAC-SHA256 bound to the account, so a hash can't be replayed on another. */
export function hashResetCode(email: string, code: string): Buffer {
  return createHmac("sha256", pepper()).update(`gatsby-reset-code:v1:${email.trim().toLowerCase()}:${code}`).digest();
}

/** Any approved staff may call this (the action layer enforces that). The
 *  returned code is shown to the advisor once and is not recoverable. */
export async function issueResetCodeForStudent(input: { email: string; actor: string }): Promise<{ code: string; expiresAt: string }> {
  const email = input.email.trim().toLowerCase();
  const code = generateResetCode();
  const { expiresAt } = await db.issueResetCode({ email, codeHash: hashResetCode(email, code), actor: input.actor });
  return { code, expiresAt };
}

/** Student side: email + code + new password. Every bad code reads the same. */
export async function redeemResetCodeForStudent(input: { email: string; code: string; newPassword: string }): Promise<void> {
  const email = input.email.trim().toLowerCase();
  const code = input.code.replace(/\s+/g, "");
  if (input.newPassword.length < 8 || input.newPassword.length > 128) throw new RangeError("Password must be 8-128 characters.");
  if (!/^\d{6}$/.test(code)) throw resetCodeRejected();
  await db.redeemResetCode({ email, codeHash: hashResetCode(email, code), passwordHash: await hashPassword(input.newPassword) });
}
