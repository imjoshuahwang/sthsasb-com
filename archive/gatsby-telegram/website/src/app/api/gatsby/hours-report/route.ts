// GET /api/gatsby/hours-report?start=&end= -> { students, windowTotal }
// Bulk, date-ranged hours across every student with entries in the window —
// replaces looping GET /hours?email= once per roster member (e.g. the
// Telegram bot's weekly advisor report in hours.py's week_report()).

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import { errorResponse, internalErrorResponse, requireGatsbyAuth } from "../_lib/auth";
import { ActionError } from "../manage/_lib/actions";

// `start`/`end` are ISO dates ("2026-08-01") or full ISO timestamps. A bare
// date is widened to cover the whole day in UTC, so "start=2026-08-01"
// includes an entry logged at 2026-08-01T23:00:00Z and "end=2026-08-07"
// includes one logged at 2026-08-07T23:59:59Z.
function widen(value: string, edge: "start" | "end"): string | null {
  const withTime = value.includes("T") ? value : `${value}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}Z`;
  const date = new Date(withTime);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const startParam = (req.nextUrl.searchParams.get("start") ?? "").trim();
  const endParam = (req.nextUrl.searchParams.get("end") ?? "").trim();
  if (!startParam || !endParam) {
    return errorResponse(400, "query params `start` and `end` (ISO dates) are required");
  }

  const start = widen(startParam, "start");
  const end = widen(endParam, "end");
  if (!start || !end) {
    return errorResponse(400, "`start` and `end` must be valid ISO dates");
  }
  if (start > end) {
    return errorResponse(400, "`start` must not be after `end`");
  }

  try {
    const report = await db.getHoursReport({ start, end });
    return NextResponse.json(report);
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.status, error.message);
    return internalErrorResponse("gatsby/hours-report", error);
  }
}
