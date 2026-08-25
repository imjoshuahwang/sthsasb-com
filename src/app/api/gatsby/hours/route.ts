// GET /api/gatsby/hours?email=... -> { entries, total }
// The single source of truth for "how many hours do I have" — this is the
// endpoint hours.py's totals() should call instead of summing its own
// markdown ledger. Empty history is not an error: 200 with total 0.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { errorResponse, requireGatsbyAuth } from "../_lib/auth";

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const email = (req.nextUrl.searchParams.get("email") ?? "").trim().toLowerCase();
  if (!email.includes("@")) {
    return errorResponse(400, "query param `email` is required");
  }

  const hours = await db.getHours(email);
  return NextResponse.json(hours);
}
