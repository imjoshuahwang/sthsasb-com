// POST /api/gatsby/cancel {signupId, studentEmail}
// Cancels as the student themselves (actor = studentEmail, asAdmin = false) —
// mirrors hours.py's own rule that a check-in can only be closed by the
// person who opened it.
//
// Uses DataAPI.getSignup(id) (fetches regardless of state) to tell apart the
// three cases that used to all collapse into one 403:
//   - unknown id            -> 404
//   - belongs to another student -> 403
//   - already cancelled/removed  -> 200 {"ok": true, "alreadyCancelled": true}
// The last one is deliberately a 200, not an error: the bot retries on flaky
// mobile networks, and a retried cancel should be a no-op success, not a
// failure that looks identical to "wrong owner".

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { revalidatePublicOpportunities } from "@/lib/data/public-cache";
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

  const signup = await db.getSignup(signupId);
  if (!signup) {
    return errorResponse(404, "signup not found");
  }
  if (signup.studentEmail !== studentEmail) {
    return errorResponse(403, "this signup doesn't belong to that student");
  }
  if (signup.state !== "active") {
    return NextResponse.json({ ok: true, alreadyCancelled: true });
  }

  await db.cancelSignup({ signupId, actor: studentEmail, asAdmin: false });
  revalidatePublicOpportunities();
  return NextResponse.json({ ok: true });
}
