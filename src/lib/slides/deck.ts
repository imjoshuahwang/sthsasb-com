// What goes on today's deck, decided before any Google API is touched.
// Pure: same inputs, same plan — which is what makes it testable and what
// lets the admin UI preview the deck without generating anything.

import type { Announcement, OpportunityWithCounts } from "../types";

export interface DeckSlide {
  heading: string;
  lines: string[];
}

export interface DeckPlan {
  /** Presentation name, e.g. "ASB Agenda — Thu, Aug 27". */
  title: string;
  dateLabel: string;
  slides: DeckSlide[];
  /** {{TOKEN}} -> replacement, applied to a copied template. */
  tokens: Record<string, string>;
}

const TZ = "America/Los_Angeles";
const fmtDate = new Intl.DateTimeFormat("en-US", {
  weekday: "long", month: "long", day: "numeric", timeZone: TZ,
});
const fmtShort = new Intl.DateTimeFormat("en-US", {
  weekday: "short", month: "short", day: "numeric", timeZone: TZ,
});
const fmtTime = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: TZ,
});
const fmtDay = new Intl.DateTimeFormat("en-CA", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: TZ,
});

/** Calendar day in school time, so "today" doesn't flip at 5pm on UTC. */
export function schoolDay(at: Date): string {
  return fmtDay.format(at);
}

export function daysUntil(startsAt: string, now: Date): number {
  const a = new Date(`${schoolDay(now)}T00:00:00Z`).getTime();
  const b = new Date(`${schoolDay(new Date(startsAt))}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export interface DeckInputs {
  now: Date;
  opportunities: OpportunityWithCounts[];
  announcements: Announcement[];
}

const COUNTDOWN_COUNT = 3;
const UPCOMING_WINDOW_DAYS = 7;

export function buildDeckPlan({ now, opportunities, announcements }: DeckInputs): DeckPlan {
  const today = schoolDay(now);
  const dateLabel = fmtDate.format(now);
  const visible = opportunities.filter((o) => o.status === "open" || o.status === "closed");

  const todays = visible
    .filter((o) => schoolDay(new Date(o.startsAt)) === today)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const ahead = visible
    .filter((o) => daysUntil(o.startsAt, now) > 0)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));

  const countdowns = ahead.slice(0, COUNTDOWN_COUNT);
  const upcoming = ahead.filter(
    (o) => daysUntil(o.startsAt, now) <= UPCOMING_WINDOW_DAYS && o.status === "open" && o.spotsLeft > 0,
  );

  const scheduleLines = todays.map(
    (o) => `${fmtTime.format(new Date(o.startsAt))} — ${o.title} · ${o.location}`,
  );
  const announcementLines = announcements.map((a) => a.body);
  const countdownLines = countdowns.map((o) => {
    const d = daysUntil(o.startsAt, now);
    return `${o.title} — ${d === 1 ? "tomorrow" : `${d} days`} (${fmtShort.format(new Date(o.startsAt))})`;
  });
  const upcomingLines = upcoming.map(
    (o) => `${o.title} — ${fmtShort.format(new Date(o.startsAt))} · ${o.spotsLeft} ${o.spotsLeft === 1 ? "spot" : "spots"} left`,
  );

  const slides: DeckSlide[] = [];
  if (scheduleLines.length) slides.push({ heading: "Today", lines: scheduleLines });
  if (announcementLines.length) slides.push({ heading: "Announcements", lines: announcementLines });
  if (countdownLines.length) slides.push({ heading: "Countdown", lines: countdownLines });
  if (upcomingLines.length) slides.push({ heading: "Sign up", lines: upcomingLines });

  const none = "Nothing today";
  return {
    title: `ASB Agenda — ${fmtShort.format(now)}`,
    dateLabel,
    slides,
    tokens: {
      "{{DATE}}": dateLabel,
      "{{TODAY}}": scheduleLines.join("\n") || none,
      "{{ANNOUNCEMENTS}}": announcementLines.join("\n") || none,
      "{{COUNTDOWN}}": countdownLines.join("\n") || none,
      "{{OPPORTUNITIES}}": upcomingLines.join("\n") || none,
    },
  };
}
