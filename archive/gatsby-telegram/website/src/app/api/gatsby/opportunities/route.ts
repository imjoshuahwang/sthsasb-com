// GET /api/gatsby/opportunities
// Open opportunities with confirmed/waitlist counts and spots left — what
// Gatsby offers a student when they text "put me down for Wednesday".
//
// Backward compatibility: every field that was on an opportunity here before
// is still on it, with the same name and the same meaning. `id` is still the
// dated occurrence and still the value POST /api/gatsby/signup wants. What is
// new is additive only:
//   - `eventId`, `seriesId`, `bonusHours` — carried straight off the record.
//   - `event` — the parent event object, so Gatsby can say "this is the
//     Wednesday shift of Homecoming setup" without a second round trip.
// `event` is best-effort: if the event lookup fails the opportunity list is
// still returned, just without the parent, because answering "what can I sign
// up for" matters more than the decoration.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/data";
import type { OpportunityEvent } from "@/lib/types";
import { errorResponse, internalErrorResponse, requireGatsbyAuth } from "../_lib/auth";
import { ActionError } from "../manage/_lib/actions";

/**
 * Parent events for exactly the shifts we are about to return, and nothing
 * else — one query against opportunity_events, constant in the number of ids.
 *
 * This used to probe the backend at runtime for a narrow read and fall back to
 * listEventPlans() when it was missing. That was a quiet trap: the probe was a
 * cast through `unknown`, so renaming the method would have compiled fine and
 * silently dropped every caller onto the slow path. getEventsByIds is on
 * DataAPI now, so the compiler keeps both backends honest and this is just a
 * function call.
 */
async function loadParentEvents(eventIds: string[]): Promise<Map<string, OpportunityEvent>> {
  const events = new Map<string, OpportunityEvent>();
  if (eventIds.length === 0) return events;
  for (const event of await db.getEventsByIds(eventIds)) events.set(event.id, event);
  return events;
}

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  try {
    const all = await db.listOpportunities();
    const open = all.filter((o) => o.status === "open");

    let events = new Map<string, OpportunityEvent>();
    try {
      events = await loadParentEvents([...new Set(open.map((o) => o.eventId).filter(Boolean))]);
    } catch {
      // Parent events are enrichment, not the answer. Fall through unenriched.
    }

    const opportunities = open.map((o) => ({ ...o, event: events.get(o.eventId) ?? null }));
    return NextResponse.json({ opportunities });
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.status, error.message);
    return internalErrorResponse("gatsby/opportunities", error);
  }
}
