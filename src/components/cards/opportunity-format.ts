// Shared formatting helpers for opportunity cards, the detail page, and My
// Hours — kept in one place so the board, /o/[id], and /me read identically.

import { format } from "date-fns";
import type { OpportunityWithCounts } from "@/lib/types";

/** "Tue, Aug 25 · 3:40–5:30 PM" (or a two-date span when it crosses midnight). */
export function formatOpportunityWhen(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const sameDay = start.toDateString() === end.toDateString();
  const datePart = format(start, "EEE, MMM d");
  const timePart = sameDay
    ? `${format(start, "h:mm a")}–${format(end, "h:mm a")}`
    : `${format(start, "h:mm a")} – ${format(end, "EEE, MMM d, h:mm a")}`;
  return `${datePart} · ${timePart}`;
}

type SpotsInput = Pick<OpportunityWithCounts, "status" | "spotsLeft" | "capacity" | "waitlistCount">;

/** "3 of 8 spots left" / "Full — waitlist open (2 waiting)" / "Closed". */
export function spotsLabel(o: SpotsInput): string {
  if (o.status === "closed") return "Closed";
  if (o.spotsLeft > 0) return `${o.spotsLeft} of ${o.capacity} spots left`;
  return o.waitlistCount > 0 ? `Full — waitlist open (${o.waitlistCount} waiting)` : "Full — waitlist open";
}

/** "Tue, Aug 25 · 3:40 PM" — the one-line form for a date row inside an event
 *  card, where the end time would push the row into a truncation at 375px. */
export function formatShiftDayTime(startsAt: string): string {
  const start = new Date(startsAt);
  return `${format(start, "EEE, MMM d")} · ${format(start, "h:mm a")}`;
}
