// Supabase Auth (Google OAuth) session reader. Only consulted when
// DATA_BACKEND=supabase and the Supabase env vars are present — see
// getSession() in ./index.ts, which tries this first and falls back to the
// dev-only mock cookie.
//
// Uses the ANON key (never the service role key) because this runs with the
// signed-in user's own cookies/JWT — exactly the client Supabase's RLS
// policies in supabase/migrations/0001_init.sql are written for.

import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import type { SessionUser } from "../types";

// Duplicated from ./index.ts on purpose (see the note there): this module
// must not import back from index.ts, so the two admin-domain checks are
// each other's mirror rather than a shared import, matching the existing
// mock.ts precedent of small pure helpers staying local to their file.
function isAdmin(email: string): boolean {
  const emails = (process.env.ADMIN_EMAILS ?? "phamm@esuhsd.org,imjoshuahwang@gmail.com")
    .split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return emails.includes(email);
}

function allowedStudentDomain(): string {
  return process.env.ALLOWED_STUDENT_DOMAIN ?? "students.esuhsd.org";
}

export async function getSupabaseSession(): Promise<SessionUser | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;

  const jar = await cookies();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return jar.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) jar.set(name, value, options);
        } catch {
          // Server Components can't write cookies (Next.js restriction, not
          // a bug) — a token refresh here is picked up on the next request
          // that hits a Route Handler or Server Action instead.
        }
      },
    },
  });

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;

  const email = (data.user.email ?? "").trim().toLowerCase();
  if (!email) return null;

  const admin = isAdmin(email);
  const student = email.endsWith(`@${allowedStudentDomain()}`);
  const staffDomain = process.env.STAFF_DOMAIN ?? "esuhsd.org";
  const staff = admin || (!student && email.endsWith(`@${staffDomain}`));
  if (!admin && !student && !staff) {
    // District-domain enforcement. The dev-only mock cookie (index.ts)
    // intentionally skips this check; real Google sign-in must not.
    return null;
  }

  const meta = data.user.user_metadata as Record<string, unknown> | undefined;
  const name =
    (typeof meta?.full_name === "string" && meta.full_name) ||
    (typeof meta?.name === "string" && meta.name) ||
    email;

  return {
    email,
    name,
    role: admin ? "admin" : staff ? "staff" : "student",
    isAdmin: admin,
    isStaff: admin || staff,
  };
}
