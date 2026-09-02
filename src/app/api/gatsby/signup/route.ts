// POST /api/gatsby/signup {studentEmail, studentName, opportunityId}
// Same db.signUp() every web signup goes through — source is Gatsby, but the
// resulting Signup row is indistinguishable from one made on the site.
// Returns the resolved signup, which carries `slot` ("confirmed" | "waitlist")
// and `position` — that's the "you're #2 on the waitlist" answer.
//
// Errors: 400 bad body, 404 no such shift, 409 the shift won't take signups
// (not open, or already over). A 500 here always means something is actually
// wrong, never that the student asked for something reasonable and was told no.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { isDataRejection } from "@/lib/data/errors";
import { errorResponse, requireGatsbyAuth } from "../_lib/auth";

export async function POST(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return errorResponse(400, "invalid JSON body");
  }
  const studentEmail = String((body as Record<string, unknown>).studentEmail ?? "").trim().toLowerCase();
  const studentName = String((body as Record<string, unknown>).studentName ?? "").trim();
  const opportunityId = String((body as Record<string, unknown>).opportunityId ?? "").trim();

  if (!studentEmail.includes("@") || !studentName || !opportunityId) {
    return errorResponse(400, "studentEmail, studentName, and opportunityId are required");
  }

  const opportunity = await db.getOpportunity(opportunityId);
  if (!opportunity) {
    return errorResponse(404, "opportunity not found");
  }
  if (opportunity.status !== "open") {
    return errorResponse(409, "this opportunity isn't open for signups");
  }

  // The status check above is a pre-read, so it can go stale between that
  // read and the write — and db.signUp() enforces two things this route never
  // saw at all: the shift may have ended, and it may have been deleted. Those
  // are refusals, not failures, and they arrive as thrown DataRejections
  // carrying the status to answer with (409 / 404). Anything else really did
  // break, and stays a 500 so it is not quietly swallowed.
  let signup;
  try {
    signup = await db.signUp({ opportunityId, studentEmail, studentName });
  } catch (err) {
    if (isDataRejection(err)) return errorResponse(err.status, err.message);
    throw err;
  }
  revalidatePublicOpportunities();
  return NextResponse.json({ signup, opportunity });
}
