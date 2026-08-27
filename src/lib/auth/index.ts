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

/**
 * How long a signed-in session survives, in seconds.
 *
 * This used to be omitted entirely, which made the cookie a *session* cookie:
 * it was thrown away the moment the browser process ended, so every student who
 * closed their Chromebook lid at the end of the day came back to a signed-out
 * site and a second "make an account" flow. 400 days is the ceiling Chrome
 * will honour for a cookie's Max-Age (anything longer is silently clamped),
 * and `src/middleware.ts` re-issues the cookie on every request, so an active
 * user's clock never actually starts running down. Staff in particular are
 * never expected to sign in twice.
 */
export const SESSION_MAX_AGE = 400 * 24 * 60 * 60;

/** Cookie attributes shared by every place that writes the session cookie. */
export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_MAX_AGE,
    secure: process.env.NODE_ENV === "production",
  };
}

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

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "phamm@esuhsd.org,phamma@esuhsd.org,imjoshuahwang@gmail.com")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}

/** Students live on this domain; anything else on the district domain is staff. */
export function allowedStudentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
}

/** The district's staff domain — a valid staff address ends in exactly this. */
export function staffDomain(): string {
  return process.env.STAFF_DOMAIN ?? "esuhsd.org";
}

export function isStudentEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(`@${allowedStudentDomain()}`);
}

/** Staff = a district address that is NOT a student address. Admins are staff too. */
export function isStaffEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  if (isStudentEmail(e)) return false;
  return e.endsWith(`@${staffDomain()}`) || isAdminEmail(e);
}

/** Staff live on @esuhsd.org, students on @students.esuhsd.org. */
export function looksLikeStaffEmail(email: string): boolean {
  return isStaffEmail(email);
}

export function roleFor(email: string): SessionUser["role"] {
  if (isAdminEmail(email)) return "admin";
  if (isStaffEmail(email)) return "staff";
  return "student";
}

/**
 * The signed-in person, or null. The stored account decides student-vs-staff —
 * never the cookie — so nobody can self-grant staff by editing it. Which staff
 * are *admins* is still an env-var list (ADMIN_EMAILS).
 */
export async function getSession(): Promise<SessionUser | null> {
  const jar = await cookies();
  const email = readSignedSession(jar.get(SESSION_COOKIE)?.value);
  if (!email) return null;

  const { db } = await import("../data");
  const account = await db.getAccount(email);
  if (!account) return null;

  const role: SessionUser["role"] =
    account.role === "staff" ? (isAdminEmail(account.email) ? "admin" : "staff") : "student";

  return {
    email: account.email,
    name: account.name,
    role,
    isAdmin: role === "admin",
    isStaff: role !== "student",
  };
}

/** Session or bust — for surfaces that already redirect unauthenticated users. */
export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) throw new Error("Not signed in.");
  return session;
}

export async function requireStaff(): Promise<SessionUser> {
  const session = await requireSession();
  if (!session.isStaff) throw new Error("Staff only.");
  return session;
}
