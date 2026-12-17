import { gzRejection } from "./signups";

export const ROSTER_SEARCH_MIN = 3;
export const ROSTER_SEARCH_LIMIT = 10;

/** The trimmed, lowercased search text, or null when it is too short to search. */
export function rosterSearchTerm(query: string): string | null {
  const q = query.trim().toLowerCase();
  return q.length >= ROSTER_SEARCH_MIN ? q : null;
}

/** Walk-ins never raise capacity: a full event refuses ("Event is full", GZ025). */
export function assertRoomForWalkIn(confirmed: number, capacity: number): void {
  if (confirmed >= capacity) throw gzRejection("GZ025");
}
