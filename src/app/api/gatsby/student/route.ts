// GET /api/gatsby/student?email=... -> { signups }
// A student's active signups (confirmed + waitlist) with opportunity info
// attached, so Gatsby can answer "what am I signed up for" without a second
// round trip per opportunity.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { errorResponse, internalErrorResponse, requireGatsbyAuth } from "../_lib/auth";
import { ActionError } from "../manage/_lib/actions";

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const email = (req.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    return errorResponse(400, "query param `email` is required");
  }

  try {
    const signups = await db.listSignupsForStudent(email);
    return NextResponse.json({ signups });
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.status, error.message);
    return internalErrorResponse("gatsby/student", error);
  }
}
