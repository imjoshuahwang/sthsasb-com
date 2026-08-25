// Dev-only sign-in. POST {email, name} sets the mock session; DELETE clears it.
// Replaced wholesale by Supabase Google OAuth (Agent B) — the login page should
// call these via fetch so swapping the backend doesn't touch the UI.

import { NextRequest, NextResponse } from "next/server";
import { MOCK_COOKIE } from "@/lib/auth";

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const name = String(body?.name ?? "").trim();
  if (!email.includes("@") || name.length < 2) {
    return NextResponse.json({ error: "Enter your full name and school email." }, { status: 400 });
  }
  const value = Buffer.from(JSON.stringify({ email, name })).toString("base64");
  const res = NextResponse.json({ ok: true });
  res.cookies.set(MOCK_COOKIE, value, { httpOnly: true, sameSite: "lax", path: "/" });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(MOCK_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
