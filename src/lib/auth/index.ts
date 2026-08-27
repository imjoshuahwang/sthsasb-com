// Session contract. Today: a base64 mock cookie set by /api/auth/mock. When
// DATA_BACKEND=supabase and Supabase env vars are present, getSession() tries a
// real Supabase Auth (Google) session first — see ./supabase-auth.ts — and
// falls back to the mock cookie otherwise. NO page may read cookies directly —
// always go through here.

import { cookies } from "next/headers";
import type { SessionUser } from "../types";
import { getSupabaseSession } from "./supabase-auth";

export const MOCK_COOKIE = "asb_mock_session";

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

export function roleFor(email: string): SessionUser["role"] {
  if (isAdminEmail(email)) return "admin";
  if (isStaffEmail(email)) return "staff";
  return "student";
}

export async function getSession(): Promise<SessionUser | null> {
  if (process.env.DATA_BACKEND === "supabase" && process.env.NEXT_PUBLIC_SUPABASE_URL) {
    const supaSession = await getSupabaseSession();
    if (supaSession) return supaSession;
  }
  const jar = await cookies();
  const raw = jar.get(MOCK_COOKIE)?.value;
  if (!raw) return null;
  try {
    const { email, name } = JSON.parse(Buffer.from(raw, "base64").toString("utf8"));
    if (typeof email !== "string" || typeof name !== "string") return null;
    const role = roleFor(email);
    return { email, name, role, isAdmin: role === "admin", isStaff: role !== "student" };
  } catch {
    return null;
  }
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
