// GET /api/gatsby/opportunities
// Open opportunities with confirmed/waitlist counts and spots left — what
// Gatsby offers a student when they text "put me down for Wednesday".

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { requireGatsbyAuth } from "../_lib/auth";

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const all = await db.listOpportunities();
  const open = all.filter((o) => o.status === "open");
  return NextResponse.json({ opportunities: open });
}
