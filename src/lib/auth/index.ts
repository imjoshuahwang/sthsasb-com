// Session contract. Today: a signed-value-free mock cookie set by
// /api/auth/mock (dev only). When DATA_BACKEND=supabase and Supabase env
// vars are present, getSession() tries a real Supabase Auth (Google)
// session first — see ./supabase-auth.ts — and falls back to the mock
// cookie otherwise. NO page may read cookies directly — always go through
// here.

import { cookies } from "next/headers";
import type { SessionUser } from "../types";
import { getSupabaseSession } from "./supabase-auth";

export const MOCK_COOKIE = "asb_mock_session";

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "phamm@esuhsd.org,imjoshuahwang@gmail.com")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

export function isAdminEmail(email: string): boolean {
  return adminEmails().includes(email.trim().toLowerCase());
}

// Real auth will enforce this on the OAuth callback; mock login doesn't.
export function allowedStudentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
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
    return { email, name, isAdmin: isAdminEmail(email) };
  } catch {
    return null;
  }
}
