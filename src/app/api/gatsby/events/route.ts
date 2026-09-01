// GET /api/gatsby/events
// The parent-event view of the same data /api/gatsby/opportunities serves:
// every event with its repeat rules and its dated shifts. Additive — this
// route is new, and nothing about /api/gatsby/opportunities changed to make
// room for it.
//
// Vocabulary, because the two nouns are easy to confuse:
//   - an EVENT is the plan ("Homecoming setup"). Its id is `eventId`. Students
//     never sign up for it.
//   - a SHIFT is one dated occurrence. Its id is `opportunityId`, and that is
//     still the one and only signup target — pass it to POST /api/gatsby/signup.
//
// `?includeHidden=true` also returns draft / scheduled / archived shifts, for
// planning questions. Default is students-eye-view only.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { requireGatsbyAuth } from "../_lib/auth";

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const includeHidden = new URL(req.url).searchParams.get("includeHidden") === "true";
  const events = await db.listEventPlans({ includeHidden });
  return NextResponse.json({ events });
}
