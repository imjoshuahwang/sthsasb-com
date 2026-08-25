// POST /api/gatsby/cancel {signupId, studentEmail}
// Cancels as the student themselves (actor = studentEmail, asAdmin = false) —
// mirrors hours.py's own rule that a check-in can only be closed by the
// person who opened it. We verify the signup belongs to studentEmail first.
//
// Ownership check note: DataAPI (src/lib/data/index.ts) has no getSignup(id)
// — only listSignupsForStudent(email), which returns that student's ACTIVE
// signups. So "not in that list" covers three distinct cases we can't tell
// apart from here: wrong owner, unknown id, and already-cancelled. All three
// come back as 403. See docs/gatsby-integration.md for why that's an accepted
// gap rather than a bug.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { errorResponse, requireGatsbyAuth } from "../_lib/auth";

export async function POST(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return errorResponse(400, "invalid JSON body");
  }
  const signupId = String((body as Record<string, unknown>).signupId ?? "").trim();
  const studentEmail = String((body as Record<string, unknown>).studentEmail ?? "").trim().toLowerCase();

  if (!signupId || !studentEmail.includes("@")) {
    return errorResponse(400, "signupId and studentEmail are required");
  }

  const mine = await db.listSignupsForStudent(studentEmail);
  const owned = mine.find((s) => s.id === signupId);
  if (!owned) {
    return errorResponse(403, "this signup doesn't belong to that student");
  }

  await db.cancelSignup({ signupId, actor: studentEmail, asAdmin: false });
  return NextResponse.json({ ok: true });
}
