// POST /api/gatsby/signup {studentEmail, studentName, opportunityId}
// Same db.signUp() every web signup goes through — source is Gatsby, but the
// resulting Signup row is indistinguishable from one made on the site.
// Returns the resolved signup, which carries `slot` ("confirmed" | "waitlist")
// and `position` — that's the "you're #2 on the waitlist" answer.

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

  const signup = await db.signUp({ opportunityId, studentEmail, studentName });
  revalidatePublicOpportunities();
  return NextResponse.json({ signup, opportunity });
}
