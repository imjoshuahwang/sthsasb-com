import { NextRequest, NextResponse } from "next/server";
import {
  MOCK_COOKIE,
  isStaffEmail,
  roleFor,
  sessionCookieOptions,
} from "@/lib/auth";
import { setStaffPassword, staffPasswordStatus, verifyStaffPassword } from "@/lib/auth/staff-auth";
import { ops } from "@/lib/data/ops";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function requestIdentity(body: unknown) {
  const input = body as { email?: unknown; name?: unknown } | null;
  const email = String(input?.email ?? "").trim().toLowerCase();
  const name = String(input?.name ?? "").trim();
  if (!EMAIL_RE.test(email) || !isStaffEmail(email)) return { error: "Use a staff school email address." };
  if (name.length < 2 || !name.includes(" ")) return { error: "Enter your full name — first and last." };
  return { email, name };
}

function signedIn(email: string, name: string) {
  const value = Buffer.from(JSON.stringify({ email, name })).toString("base64");
  const response = NextResponse.json({ ok: true, role: roleFor(email) });
  response.cookies.set(MOCK_COOKIE, value, sessionCookieOptions());
  return response;
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const identity = requestIdentity(body);
  if ("error" in identity) return NextResponse.json(identity, { status: 400 });
  const action = String((body as { action?: unknown })?.action ?? "");

  if (action === "status") return NextResponse.json(await staffPasswordStatus(identity.email));

  const password = String((body as { password?: unknown })?.password ?? "");
  if (action === "set") {
    const result = await setStaffPassword(identity.email, password);
    if (result.error) return NextResponse.json(result, { status: 400 });
    return signedIn(identity.email, identity.name);
  }

  if (action === "verify") {
    const result = await verifyStaffPassword(identity.email, password);
    if (result.ok) return signedIn(identity.email, identity.name);
    if (result.alert) ops.recordStaffLoginAlert(identity.email, 20);
    if (result.lockedUntil) {
      return NextResponse.json(
        { error: "Too many attempts. Try again when the countdown ends.", lockedUntil: result.lockedUntil },
        { status: 429 },
      );
    }
    return NextResponse.json({ error: "That's not the password for this account." }, { status: 401 });
  }

  return NextResponse.json({ error: "Unknown staff sign-in step." }, { status: 400 });
}
