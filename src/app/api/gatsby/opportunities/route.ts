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
import type { NarrowEventReads } from "@/lib/data/supabase";
import type { OpportunityEvent } from "@/lib/types";
import { requireGatsbyAuth } from "../_lib/auth";

/**
 * Parent events for exactly the shifts we are about to return, and nothing
 * else. The Supabase backend answers this in ONE query against
 * opportunity_events. A backend that does not implement the narrow read falls
 * back to listEventPlans() — same answer, more rows; the mock is in-memory so
 * the difference does not matter there.
 *
 * Type-only import: `NarrowEventReads` is erased at build time, so this file
 * still runs against whichever backend DATA_BACKEND selected.
 */
async function loadParentEvents(eventIds: string[]): Promise<Map<string, OpportunityEvent>> {
  const events = new Map<string, OpportunityEvent>();
  if (eventIds.length === 0) return events;

  const narrow = (db as unknown as Partial<NarrowEventReads>).getEventsByIds;
  if (typeof narrow === "function") {
    for (const event of await narrow(eventIds)) events.set(event.id, event);
    return events;
  }
  for (const plan of await db.listEventPlans({ includeHidden: true })) {
    events.set(plan.event.id, plan.event);
  }
  return events;
}

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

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
}
