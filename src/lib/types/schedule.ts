import type { OpportunityWithCounts } from "./signups";

// ---------------------------------------------------------------------------
// Parent events, series, and recurrence
//
// The ASB advisor plans an EVENT ("Homecoming setup") that happens on several dates;
// students sign up for one dated SHIFT at a time. Those two nouns used to be
// the same row, which is why "edit the event" and "edit Tuesday" were the same
// action and why a recurring event could not exist at all. The split is:
// OpportunityEvent (the plan) -> OpportunitySeries (the repeat rule, optional)
// -> Opportunity (the dated shift students actually join).
// ---------------------------------------------------------------------------

/** Every date in this domain is a wall-clock date at the school, never a UTC
 *  date. A shift at 3pm is at 3pm on both sides of a DST change, so dates and
 *  times are stored as civil strings and only resolved to an instant against
 *  this zone. */
export const SCHOOL_TIME_ZONE = "America/Los_Angeles";

/** "YYYY-MM-DD" in SCHOOL_TIME_ZONE. Deliberately not a Date: a Date is an
 *  instant, and an instant cannot represent "the 14th" without already having
 *  picked a timezone. */
export type SchoolDate = string;

/** "HH:MM", 24-hour, in SCHOOL_TIME_ZONE. */
export type TimeOfDay = string;

// Room 803 is the ASB room; two hours is the length of the shift the ASB advisor
// actually schedules and the credit he actually grants. They are defaults on
// the form, not constraints — every one is editable per shift.
export const DEFAULT_SHIFT_LOCATION = "Room 803";
export const DEFAULT_SHIFT_DURATION_MINUTES = 120;
export const DEFAULT_SHIFT_HOURS_VALUE = 2;

/** One school year. Every schedule must end, and must end within this many
 *  days of its first date — an unbounded or multi-year repeat is a mistake
 *  someone makes once and then has to clean up a thousand rows by hand. */
export const MAX_SCHEDULE_SPAN_DAYS = 365;

/**
 * The plan a student never signs up for directly. Holds the identity and
 * presentation shared by all of its shifts; anything that varies per date
 * (time, capacity, credit) lives on the shift or the series template.
 */
export interface OpportunityEvent {
  id: string;
  name: string;
  /** Shown once at the top of the event page — the "here is what this is and
   *  why it matters" paragraph, distinct from a per-shift description. */
  welcomeMessage: string;
  category: string; // same free-text bucket as Opportunity.category
  /** Prefilled into every new shift on this event; a shift may override it. */
  defaultLocation: string;
  color: string; // card band color inherited by shifts
  createdBy: string;
  createdAt: string;
  /** Set when staff archived the event: hidden from the student board, history kept. */
  archivedAt?: string | null;
  /** Signing up needs a permission slip on file for the current school year (#178). */
  requiresSlip?: boolean;
}

/**
 * What every occurrence of a series looks like. Stored once on the series so
 * a "change all" edit is one write instead of one write per date, and so a
 * newly added date is generated from the same source the old ones were.
 */
export interface ShiftTemplate {
  title: string;
  details?: string;
  description: string;
  location: string;
  startTime: TimeOfDay;
  durationMinutes: number;
  capacity: number;
  hoursValue: number;
  bonusHours: number;
}

/** Explicit dates the organizer picked on the calendar. The last date is the
 *  end date, so the required-end-date rule is satisfied by construction. */
export interface DatesSchedule {
  kind: "dates";
  dates: SchoolDate[];
}

export interface DailySchedule {
  kind: "daily";
  interval: number; // every N days, N >= 1
  startsOn: SchoolDate;
  endsOn: SchoolDate; // required — see MAX_SCHEDULE_SPAN_DAYS
}

export interface WeeklySchedule {
  kind: "weekly";
  interval: number; // every N weeks, N >= 1
  /** 0 = Sunday .. 6 = Saturday, matching Date#getDay. At least one. */
  weekdays: number[];
  startsOn: SchoolDate;
  endsOn: SchoolDate;
}

/** 1st..4th, or -1 for "last" — the only ordinals a month can guarantee. */
export type MonthlyOrdinal = 1 | 2 | 3 | 4 | -1;

/** "The 14th of every month". Months without that day are SKIPPED, not rolled
 *  forward: someone who says "the 31st" means the 31st, and silently putting
 *  the shift on March 3rd because February is short is a wrong answer that
 *  looks like a right one. */
export interface MonthlyByDaySchedule {
  kind: "monthly";
  mode: "day_of_month";
  interval: number; // every N months
  dayOfMonth: number; // 1..31
  startsOn: SchoolDate;
  endsOn: SchoolDate;
}

/** "The second Tuesday of every month". */
export interface MonthlyByWeekdaySchedule {
  kind: "monthly";
  mode: "weekday_of_month";
  interval: number;
  ordinal: MonthlyOrdinal;
  weekday: number; // 0..6, Date#getDay
  startsOn: SchoolDate;
  endsOn: SchoolDate;
}

export type MonthlySchedule = MonthlyByDaySchedule | MonthlyByWeekdaySchedule;

/** The repeat rule. Validated by opportunityScheduleSchema in
 *  src/lib/opportunities/schedule.ts — that Zod schema, not this type, is
 *  what enforces the required end date and the one-school-year cap, so
 *  untrusted input (Gatsby API, admin form) cannot smuggle a ten-year repeat
 *  past the expander. */
export type OpportunitySchedule = DatesSchedule | DailySchedule | WeeklySchedule | MonthlySchedule;

/**
 * A repeat rule bound to one event. Deleting a series does not delete the
 * shifts it produced — occurrences are the signup target and outlive the rule
 * that generated them.
 */
export interface OpportunitySeries {
  id: string;
  eventId: string;
  template: ShiftTemplate;
  schedule: OpportunitySchedule;
  createdBy: string;
  createdAt: string;
}

/** One dated slot produced by expanding a schedule, before it becomes an
 *  Opportunity row. Pure output: no id, no counts, no persistence. */
export interface ScheduledOccurrence {
  /** The school-local date this slot lands on. */
  date: SchoolDate;
  startsAt: string; // ISO instant
  endsAt: string; // ISO instant
}

/**
 * Which occurrences a series edit touches. Chosen at the moment of the edit
 * because the same form serves all three, and the wrong default is the
 * failure mode people remember ("I moved one Tuesday and it moved all of
 * them"). "future" means this occurrence and every later one in the series.
 */
export type SeriesEditScope = "occurrence" | "future" | "series";

/** An event plus everything hanging off it — the unit the planner screen and
 *  the student event page both read. Shifts carry counts because both callers
 *  immediately need spots-left. */
export interface EventPlan {
  event: OpportunityEvent;
  series: OpportunitySeries[];
  shifts: OpportunityWithCounts[];
}
