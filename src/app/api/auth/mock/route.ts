// Sign-in endpoint. POST {email, name} sets the session cookie; DELETE clears
// it. Replaced wholesale by Supabase Google OAuth once that's turned on — the
// login page calls these via fetch so swapping the backend doesn't touch the UI.

import { NextRequest, NextResponse } from "next/server";
import {
  MOCK_COOKIE,
  allowedStudentDomain,
  isStaffEmail,
  isStudentEmail,
  roleFor,
  sessionCookieOptions,
  staffDomain,
} from "@/lib/auth";
import { ops } from "@/lib/data/ops";

// Deliberately strict: a typo'd address becomes a second identity with its own
// hours total, which is the one failure mode this system cannot recover from
// cleanly. Better to reject at the door.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const name = String(body?.name ?? "").trim();

  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
  }
  if (name.length < 2 || !name.includes(" ")) {
    return NextResponse.json(
      { error: "Enter your full name — first and last. This is how your hours are recorded." },
      { status: 400 },
    );
  }
  if (!isStudentEmail(email) && !isStaffEmail(email)) {
    return NextResponse.json(
      {
        error:
          `Use your school account — a student address ends in @${allowedStudentDomain()}, ` +
          `staff addresses end in @${staffDomain()}.`,
      },
      { status: 403 },
    );
  }
  // The browser flow uses /api/auth/staff for staff credentials. Keeping this
  // endpoint as a staff bypass would make the password and lockout rules UI
  // decoration instead of server-side enforcement.
  if (isStaffEmail(email)) {
    return NextResponse.json({ error: "Staff accounts sign in with their password." }, { status: 403 });
  }

  const value = Buffer.from(JSON.stringify({ email, name })).toString("base64");
  const res = NextResponse.json({ ok: true, role: roleFor(email) });
  res.cookies.set(MOCK_COOKIE, value, sessionCookieOptions());

  // First sign-in creates the roster record, so a student who just made an
  // account shows up in the roster and in "students without hours" immediately
  // rather than only after their first signup.
  //
  // Students only. This used to run for every sign-in, which put Mr. Pham on
  // the student roster and counted him among the students with zero hours —
  // an adult is not behind on a graduation requirement.
  if (isStudentEmail(email)) ops.ensureStudent({ email, name });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(MOCK_COOKIE, "", { ...sessionCookieOptions(), maxAge: 0 });
  return res;
}
