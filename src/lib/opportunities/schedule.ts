// The recurrence engine. Pure by policy: no I/O, no `next/*`, no database, no
// clock reads beyond what the caller passes in. Both backends and the admin
// planner preview call this same function, so "what dates will this create?"
// has exactly one answer and the preview cannot disagree with what gets saved.
//
// Timezone handling, and why it is written by hand here: the school is in
// America/Los_Angeles and a 3pm shift is at 3pm on both sides of a DST change.
// Calendar arithmetic uses UTC-anchored *civil* dates, so the machine's own
// timezone never reaches the output. The single conversion from "wall clock at
// the school" to "instant" goes through Intl.DateTimeFormat with an explicit
// timeZone. That conversion is the only timezone-aware step.

import { z } from "zod";

// Type-only on purpose. This module must stay importable by a plain
// `node --test` file, and Node's TypeScript stripping cannot resolve an
// extensionless relative import that survives erasure — so the two constants
// below are re-declared here and pinned to the ones in ../types by their
// literal types. Change either constant there and this file stops compiling,
// which is the whole point of the annotation.
import type {
  MAX_SCHEDULE_SPAN_DAYS as MaxScheduleSpanDays, SCHOOL_TIME_ZONE as SchoolTimeZone,
  OpportunitySchedule, ScheduledOccurrence, SchoolDate, ShiftTemplate,
} from "../types";

const MAX_SCHEDULE_SPAN_DAYS: typeof MaxScheduleSpanDays = 365;
const SCHOOL_TIME_ZONE: typeof SchoolTimeZone = "America/Los_Angeles";

// ---------------------------------------------------------------------------
// Civil dates
// ---------------------------------------------------------------------------

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** A "YYYY-MM-DD" string as a Date anchored at UTC noon. Civil-date arithmetic
 *  must not use the host's local calendar: some zones have historically
 *  skipped an entire local day, which made a real school date fail validation
 *  when this code ran under that host timezone. */
function civilToDate(date: SchoolDate): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0, 0));
}

function pad(n: number, width = 2): string {
  return String(n).padStart(width, "0");
}

function dateToCivil(dt: Date): SchoolDate {
  return `${pad(dt.getUTCFullYear(), 4)}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

/** True only for a string that is both well-formed and a real calendar day —
 *  "2026-02-30" passes the regex and must not pass this. */
function isRealCivilDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  return dateToCivil(civilToDate(value)) === value;
}

/** Whole days between two civil dates. UTC anchors make this exact and host
 *  timezone independent. */
function daysBetween(from: SchoolDate, to: SchoolDate): number {
  const ms = civilToDate(to).getTime() - civilToDate(from).getTime();
  return ms / 86_400_000;
}

function addCivilDays(date: Date, days: number): Date {
  return new Date(Date.UTC(
    date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days, 12, 0, 0, 0,
  ));
}

function addCivilMonths(date: Date, months: number): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1, 12, 0, 0, 0));
}

function startOfCivilWeek(date: Date): Date {
  return addCivilDays(date, -date.getUTCDay());
}

function startOfCivilMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 12, 0, 0, 0));
}

function daysInCivilMonth(date: Date): number {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0, 12)).getUTCDate();
}

// ---------------------------------------------------------------------------
// Wall clock -> instant, in SCHOOL_TIME_ZONE
// ---------------------------------------------------------------------------

const zoneParts = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  hour12: false,
  year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});

/** How far SCHOOL_TIME_ZONE is ahead of UTC at a given instant, in ms
 *  (negative for Los Angeles). Read by formatting the instant into the zone
 *  and asking what the difference is. */
function zoneOffsetMs(instant: Date): number {
  const parts: Record<string, number> = {};
  for (const part of zoneParts.formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  // Some ICU builds render midnight as hour 24 under hour12: false.
  const hour = parts.hour === 24 ? 0 : parts.hour;
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, hour, parts.minute, parts.second);
  return asUtc - instant.getTime();
}

function zonedWallClockMs(instant: Date): number {
  const parts: Record<string, number> = {};
  for (const part of zoneParts.formatToParts(instant)) {
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  }
  const hour = parts.hour === 24 ? 0 : parts.hour;
  return Date.UTC(parts.year, parts.month - 1, parts.day, hour, parts.minute, parts.second);
}

/**
 * The instant at which the school's clock reads `date` at `time`.
 *
 * Candidate offsets are sampled on both sides of the requested wall time. A
 * wall-clock time that does not exist (2:30am on the spring-forward Sunday)
 * resolves forward by the size of the gap; an ambiguous one (1:30am on the
 * fall-back Sunday) resolves to the first, still-daylight-time occurrence.
 */
export function schoolWallClockToInstant(date: SchoolDate, time: string): Date {
  if (!isRealCivilDate(date)) {
    throw new RangeError("Expected a real calendar date as YYYY-MM-DD.");
  }
  if (!TIME_RE.test(time)) {
    throw new RangeError("Expected a 24-hour time as HH:MM.");
  }
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const naive = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  // The offsets on either side of the requested wall time cover ordinary,
  // ambiguous, and missing times without minute-by-minute searching.
  const offsets = new Set([
    zoneOffsetMs(new Date(naive - 36 * 3_600_000)),
    zoneOffsetMs(new Date(naive)),
    zoneOffsetMs(new Date(naive + 36 * 3_600_000)),
  ]);
  const candidates = [...offsets].map((offset) => {
    const instant = new Date(naive - offset);
    return { instant, wallDelta: zonedWallClockMs(instant) - naive };
  });

  // A fall-back time has two exact candidates; the earlier instant is the
  // first, still-daylight occurrence promised by this function's contract.
  const exact = candidates
    .filter((candidate) => candidate.wallDelta === 0)
    .sort((a, b) => a.instant.getTime() - b.instant.getTime());
  if (exact[0]) return exact[0].instant;

  // A spring-forward time has no exact candidate. Move by the size of the gap
  // (02:30 -> 03:30 in Los Angeles), matching Temporal's compatible behavior.
  const forward = candidates
    .filter((candidate) => candidate.wallDelta > 0)
    .sort((a, b) => a.wallDelta - b.wallDelta);
  if (forward[0]) return forward[0].instant;

  throw new RangeError(`Could not resolve ${date} ${time} in ${SCHOOL_TIME_ZONE}.`);
}

// ---------------------------------------------------------------------------
// Zod schemas
//
// The end date and the one-school-year cap are enforced HERE, not only in the
// expander, so that an untrusted payload (Gatsby API, a hand-built admin POST)
// is rejected at the boundary instead of being trusted because the expander
// happened to stop early.
// ---------------------------------------------------------------------------

export const schoolDateSchema = z
  .string()
  .refine(isRealCivilDate, { message: "Expected a real calendar date as YYYY-MM-DD." });

export const timeOfDaySchema = z
  .string()
  .regex(TIME_RE, { message: "Expected a 24-hour time as HH:MM." });

const intervalSchema = z
  .number()
  .int()
  .min(1, { message: "Repeat interval must be at least 1." })
  .max(MAX_SCHEDULE_SPAN_DAYS, { message: "Repeat interval is implausibly large." });

const weekdaySchema = z.number().int().min(0).max(6);

/** One date per day across the inclusive maximum span. Also caps untrusted
 *  manual-date arrays before they can become an unbounded sort/dedupe job. */
const MAX_OCCURRENCES = MAX_SCHEDULE_SPAN_DAYS + 1;

/** startsOn <= endsOn, and the whole run fits inside one school year. */
function spanRules<T extends { startsOn: string; endsOn: string }>(schema: z.ZodType<T>) {
  return schema
    .refine((value) => (
      !isRealCivilDate(value.startsOn)
      || !isRealCivilDate(value.endsOn)
      || daysBetween(value.startsOn, value.endsOn) >= 0
    ), {
      message: "The end date must not be before the start date.",
    })
    .refine((value) => (
      !isRealCivilDate(value.startsOn)
      || !isRealCivilDate(value.endsOn)
      || daysBetween(value.startsOn, value.endsOn) <= MAX_SCHEDULE_SPAN_DAYS
    ), {
      message: `A repeating schedule may not run longer than one school year (${MAX_SCHEDULE_SPAN_DAYS} days).`,
    });
}

export const datesScheduleSchema = z
  .object({
    kind: z.literal("dates"),
    dates: z
      .array(schoolDateSchema)
      .min(1, { message: "Pick at least one date." })
      .max(MAX_OCCURRENCES, { message: `Pick no more than ${MAX_OCCURRENCES} dates.` }),
  })
  .refine(
    (value) => {
      // Let the item/minimum validators report malformed or empty input. A
      // cross-field rule must never turn ordinary bad input into a TypeError.
      if (value.dates.length === 0 || !value.dates.every(isRealCivilDate)) return true;
      const sorted = [...value.dates].sort();
      return daysBetween(sorted[0], sorted[sorted.length - 1]) <= MAX_SCHEDULE_SPAN_DAYS;
    },
    { message: `Dates may not span more than one school year (${MAX_SCHEDULE_SPAN_DAYS} days).` },
  );

export const dailyScheduleSchema = spanRules(
  z.object({
    kind: z.literal("daily"),
    interval: intervalSchema,
    startsOn: schoolDateSchema,
    endsOn: schoolDateSchema,
  }),
);

export const weeklyScheduleSchema = spanRules(
  z.object({
    kind: z.literal("weekly"),
    interval: intervalSchema,
    weekdays: z.array(weekdaySchema).min(1, { message: "Pick at least one weekday." }),
    startsOn: schoolDateSchema,
    endsOn: schoolDateSchema,
  }),
);

export const monthlyByDayScheduleSchema = spanRules(
  z.object({
    kind: z.literal("monthly"),
    mode: z.literal("day_of_month"),
    interval: intervalSchema,
    dayOfMonth: z.number().int().min(1).max(31),
    startsOn: schoolDateSchema,
    endsOn: schoolDateSchema,
  }),
);

export const monthlyByWeekdayScheduleSchema = spanRules(
  z.object({
    kind: z.literal("monthly"),
    mode: z.literal("weekday_of_month"),
    interval: intervalSchema,
    ordinal: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
    weekday: weekdaySchema,
    startsOn: schoolDateSchema,
    endsOn: schoolDateSchema,
  }),
);

export const monthlyScheduleSchema = z.union([
  monthlyByDayScheduleSchema,
  monthlyByWeekdayScheduleSchema,
]);

export const opportunityScheduleSchema = z.union([
  datesScheduleSchema,
  dailyScheduleSchema,
  weeklyScheduleSchema,
  monthlyByDayScheduleSchema,
  monthlyByWeekdayScheduleSchema,
]);

/** The template fields the expander needs. A full ShiftTemplate satisfies it. */
export const shiftTemplateSchema = z.object({
  details: z.string().max(500).optional(),
  title: z.string().min(1),
  description: z.string(),
  location: z.string(),
  startTime: timeOfDaySchema,
  durationMinutes: z.number().int().min(1).max(24 * 60),
  capacity: z.number().int().min(0),
  hoursValue: z.number().min(0),
  bonusHours: z.number().min(0),
});

// The hand-written types in ../types.ts and the schemas above must stay the
// same shape; these two aliases fail the build the moment they drift.
type AssertAssignable<Target, Source extends Target> = Source;
export type ScheduleSchemaMatchesType = AssertAssignable<
  OpportunitySchedule, z.infer<typeof opportunityScheduleSchema>
>;
export type ScheduleTypeMatchesSchema = AssertAssignable<
  z.infer<typeof opportunityScheduleSchema>, OpportunitySchedule
>;

// ---------------------------------------------------------------------------
// Expansion
// ---------------------------------------------------------------------------

/** The dates a schedule lands on, deduplicated and in chronological order.
 *  Exported on its own because the planner's calendar preview wants the days
 *  highlighted before it knows the times. Throws ZodError on an invalid or
 *  over-long schedule. */
export function expandScheduleDates(schedule: OpportunitySchedule): SchoolDate[] {
  const parsed = opportunityScheduleSchema.parse(schedule);
  const dates: SchoolDate[] = [];

  if (parsed.kind === "dates") {
    dates.push(...parsed.dates);
  } else if (parsed.kind === "daily") {
    const last = civilToDate(parsed.endsOn);
    let cursor = civilToDate(parsed.startsOn);
    while (cursor.getTime() <= last.getTime() && dates.length < MAX_OCCURRENCES) {
      dates.push(dateToCivil(cursor));
      cursor = addCivilDays(cursor, parsed.interval);
    }
  } else if (parsed.kind === "weekly") {
    const first = civilToDate(parsed.startsOn);
    const last = civilToDate(parsed.endsOn);
    // Anchor on the Sunday of the first week so "every 2 weeks" counts whole
    // calendar weeks rather than 14-day blocks from an arbitrary weekday.
    // startOfWeek returns local midnight; re-anchor at noon like every other
    // civil date in this file. Without this the generated days sit 12 hours
    // BEFORE `first`, so a schedule whose start date is itself one of the
    // selected weekdays ("every Monday, starting Monday") silently loses its
    // very first date — the same midnight-vs-noon trap the monthly branch
    // below already guards against.
    let weekStart = startOfCivilWeek(first);
    const weekdays = [...new Set(parsed.weekdays)].sort((a, b) => a - b);
    while (weekStart.getTime() <= last.getTime() && dates.length < MAX_OCCURRENCES) {
      for (const weekday of weekdays) {
        const day = addCivilDays(weekStart, weekday);
        if (day.getTime() >= first.getTime() && day.getTime() <= last.getTime()) {
          dates.push(dateToCivil(day));
        }
      }
      weekStart = addCivilDays(weekStart, parsed.interval * 7);
    }
  } else {
    const first = civilToDate(parsed.startsOn);
    const last = civilToDate(parsed.endsOn);
    let month = startOfCivilMonth(first);
    while (month.getTime() <= last.getTime() && dates.length < MAX_OCCURRENCES) {
      const day = parsed.mode === "day_of_month"
        ? dayOfMonthIn(month, parsed.dayOfMonth)
        : nthWeekdayIn(month, parsed.ordinal, parsed.weekday);
      if (day && day.getTime() >= first.getTime() && day.getTime() <= last.getTime()) {
        dates.push(dateToCivil(day));
      }
      month = addCivilMonths(month, parsed.interval);
    }
  }

  return [...new Set(dates)].sort();
}

/** null when the month is too short — February has no 31st, and the shift
 *  simply does not happen that month. */
function dayOfMonthIn(month: Date, dayOfMonth: number): Date | null {
  if (dayOfMonth > daysInCivilMonth(month)) return null;
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), dayOfMonth, 12, 0, 0, 0));
}

/** ordinal 1..4 counts forward from the first matching weekday; -1 counts back
 *  from the last one. A month with only four Tuesdays has no fifth, which is
 *  exactly why the ordinal stops at 4 and offers "last" instead. */
function nthWeekdayIn(month: Date, ordinal: number, weekday: number): Date | null {
  const daysInMonth = daysInCivilMonth(month);
  if (ordinal === -1) {
    const lastDay = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), daysInMonth, 12));
    const back = (lastDay.getUTCDay() - weekday + 7) % 7;
    return addCivilDays(lastDay, -back);
  }
  const firstDay = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1, 12));
  const forward = (weekday - firstDay.getUTCDay() + 7) % 7;
  const dayNumber = 1 + forward + (ordinal - 1) * 7;
  if (dayNumber > daysInMonth) return null;
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), dayNumber, 12));
}

/**
 * The dated slots a schedule produces for one shift template.
 *
 * `endsAt` is `startsAt` plus the template's duration in ELAPSED time, not in
 * wall-clock arithmetic: a two-hour shift is two hours of work even on the
 * weekend the clocks move. `startsAt` is the opposite — it is pinned to the
 * wall clock, so a 3pm shift stays 3pm local across both the November and
 * March transitions.
 *
 * Throws ZodError if the schedule is invalid, has no end date, or exceeds one
 * school year. Never returns duplicates, and always returns chronologically.
 */
export function expandSchedule(
  schedule: OpportunitySchedule,
  template: Pick<ShiftTemplate, "startTime" | "durationMinutes">,
): ScheduledOccurrence[] {
  const startTime = timeOfDaySchema.parse(template.startTime);
  const durationMinutes = z.number().int().min(1).max(24 * 60).parse(template.durationMinutes);

  return expandScheduleDates(schedule).map((date) => {
    const startsAt = schoolWallClockToInstant(date, startTime);
    const endsAt = new Date(startsAt.getTime() + durationMinutes * 60_000);
    return { date, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() };
  });
}

/** The civil date an existing instant falls on at the school. The inverse of
 *  schoolWallClockToInstant's date half — used when an occurrence's date has
 *  to be recovered from a stored starts_at (copy, scoped edits). */
export function schoolDateOf(instant: Date | string): SchoolDate {
  const dt = typeof instant === "string" ? new Date(instant) : instant;
  const parts: Record<string, string> = {};
  for (const part of zoneParts.formatToParts(dt)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** The school-local wall clock time ("HH:MM") of an instant. */
export function schoolTimeOf(instant: Date | string): string {
  const dt = typeof instant === "string" ? new Date(instant) : instant;
  const parts: Record<string, string> = {};
  for (const part of zoneParts.formatToParts(dt)) {
    if (part.type !== "literal") parts[part.type] = part.value;
  }
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return `${hour}:${parts.minute}`;
}

/** Whole days from `from` to `to`, both school-local dates. Exported for the
 *  copy-an-event path, which shifts every shift by the same day delta so the
 *  relative spacing of a multi-day event survives the copy. */
export function shiftDateBy(date: SchoolDate, days: number): SchoolDate {
  return dateToCivil(addCivilDays(civilToDate(date), days));
}

export function daysBetweenSchoolDates(from: SchoolDate, to: SchoolDate): number {
  return daysBetween(from, to);
}
