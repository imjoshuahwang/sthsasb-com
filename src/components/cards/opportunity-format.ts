// Shared formatting for opportunity cards, /o/[id], the board and My Hours —
// kept in one place so every surface reads identically.

import { format } from "date-fns";
import type { OpportunityStatus, OpportunityWithCounts } from "@/lib/types";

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

/**
 * Capacity, split into a short badge and an optional detail line.
 *
 * It used to be one string — "Full — waitlist open (2 waiting)" — which is 30
 * characters inside a fixed-height, `whitespace-nowrap`, `overflow-hidden`
 * badge sharing a row with another label. It clipped, and the clipped part was
 * the number a student actually needed. Short label, separate detail: the
 * badge can no longer outgrow its box, and the waitlist depth gets a line
 * where it fits.
 */
export function spotsBadge(o: SpotsInput): { label: string; detail: string | null; tone: "open" | "tight" | "full" | "closed" } {
  if (o.status === "closed") return { label: "Closed", detail: null, tone: "closed" };
  if (o.status === "draft") return { label: "Draft", detail: "Not visible to students", tone: "closed" };
  if (o.status === "scheduled") return { label: "Scheduled", detail: "Publishes automatically", tone: "closed" };
  if (o.spotsLeft > 0) {
    return {
      label: `${o.spotsLeft} left`,
      detail: `${o.capacity - o.spotsLeft} of ${o.capacity} filled`,
      tone: o.spotsLeft <= Math.max(1, Math.round(o.capacity * 0.25)) ? "tight" : "open",
    };
  }
  return {
    label: "Waitlist",
    detail: o.waitlistCount > 0 ? `Full · ${o.waitlistCount} waiting` : "Full · be first in line",
    tone: "full",
  };
}

/** Single-line form, for places with room for exactly one string (CSV, exports, Gatsby). */
export function spotsLabel(o: SpotsInput): string {
  const { label, detail } = spotsBadge(o);
  return detail ? `${label} — ${detail}` : label;
}

/**
 * Status as a human reads it. Sentence case, always — a `capitalize` CSS class
 * over the raw enum produced "Open" in one place and a bare lowercase "open now"
 * in another, which is how the same state ended up looking like two states.
 */
export const STATUS_LABEL: Record<OpportunityStatus, string> = {
  draft: "Draft",
  scheduled: "Scheduled",
  open: "Open",
  closed: "Closed",
  archived: "Archived",
};

/** The wording used when *choosing* a status on a form, where "Open" alone is ambiguous. */
export const STATUS_CHOICE_LABEL: Record<"draft" | "scheduled" | "open", string> = {
  open: "Open now",
  draft: "Save as draft",
  scheduled: "Schedule for later",
};
