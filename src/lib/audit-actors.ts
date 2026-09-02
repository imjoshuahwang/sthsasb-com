// Turning audit actors back into people.
//
// Audit rows store the actor as an email — the only identifier that is stable
// and always present at write time. The admin audit page wants the person, so
// this splits the actors on a page into "the roster already knows this one"
// and "this one needs its own lookup", which is the expensive half.
//
// Pure and backend-free on purpose: the page does the I/O, this decides how
// little of it is needed, and a test can check the deduping and the cap
// without a database or a rendered page.

import { properName } from "./students";

/** One query per name, so the tail is capped. 25 distinct actors is far more
 *  than a 200-row page of one school's activity produces; a page that somehow
 *  exceeds it degrades to showing emails for the overflow, never to a slow
 *  page. */
export const ACTOR_LOOKUP_CAP = 25;

const normalize = (email: string) => email.trim().toLowerCase();

export function planActorNames(
  actors: Iterable<string>,
  roster: readonly { email: string; name: string }[],
  cap: number = ACTOR_LOOKUP_CAP,
): { names: Record<string, string>; lookup: string[] } {
  const rosterNames = new Map(roster.map((s) => [normalize(s.email), s.name]));
  const names: Record<string, string> = {};
  const lookup: string[] = [];

  for (const raw of new Set([...actors].map(normalize).filter(Boolean))) {
    const known = rosterNames.get(raw);
    // properName, not displayName: this is an admin-only surface, and "Alex T."
    // in an audit log is worse than useless when two Alexes are on the roster.
    if (known) names[raw] = properName(known);
    else lookup.push(raw);
  }

  return { names, lookup: lookup.slice(0, cap) };
}
