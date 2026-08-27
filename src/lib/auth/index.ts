// Session contract. A signed cookie holds the account email; everything else
// is looked up server-side, so a tampered cookie can't grant admin.
//
// Two ways in:
//   student — email + password they created
//   staff   — email + the shared staff code (STAFF_CODE, default 3893)
// NO page may read cookies directly — always go through here.

import { cookies } from "next/headers";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SessionUser } from "../types";

export const SESSION_COOKIE = "asb_session";

function secret(): string {
  return process.env.SESSION_SECRET ?? "sths-asb-dev-secret";
}

/** value = base64(email).signature — signature stops cookie forgery. */
export function signSession(email: string): string {
  const payload = Buffer.from(email.toLowerCase()).toString("base64url");
  const sig = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readSignedSession(raw: string | undefined): string | null {
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    return Buffer.from(payload, "base64url").toString("utf8");
  } catch {
    return null;
  }
}

/**
 * The signed-in person, or null. Role comes from the stored account — never
 * from the cookie — so admin can't be self-granted.
 */
export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const email = readSignedSession(jar.get(SESSION_COOKIE)?.value);
  if (!email) return null;

  const { db } = await import("../data");
  const account = await db.getAccount(email);
  if (!account) return null;

  return {
    email: account.email,
    name: account.name,
    isAdmin: account.role === "staff",
  };
}

export function allowedStudentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
}

/** Staff live on @esuhsd.org, students on @students.esuhsd.org. */
export function looksLikeStaffEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return e.endsWith("@esuhsd.org") && !e.endsWith(`@${allowedStudentDomain()}`);
}
