// Shared formatting helpers for opportunity cards, the detail page, and My
// Hours — kept in one place so the board, /o/[id], and /me read identically.

import type { OpportunityWithCounts } from "@/lib/types";

// This module is imported by client cards. Native formatters keep date-fns out
// of their hydration bundle while preserving the app's fixed English labels.
// timeZone is pinned to school time so the Vercel server (UTC) and any browser
// render identical text; an unpinned formatter caused hydration error #418.
const SCHOOL_TIME_ZONE = "America/Los_Angeles";
const dayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  weekday: "short",
  month: "short",
  day: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

/** "Tue, Aug 25 · 3:40–5:30 PM" (or a two-date span when it crosses midnight). */
export function formatOpportunityWhen(startsAt: string, endsAt: string): string {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const datePart = dayFormatter.format(start);
  // Same school-time day, not the runtime's local day.
  const sameDay = datePart === dayFormatter.format(end);
  const timePart = sameDay
    ? `${timeFormatter.format(start)}–${timeFormatter.format(end)}`
    : `${timeFormatter.format(start)} – ${dayFormatter.format(end)}, ${timeFormatter.format(end)}`;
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
  return `${dayFormatter.format(start)} · ${timeFormatter.format(start)}`;
}
