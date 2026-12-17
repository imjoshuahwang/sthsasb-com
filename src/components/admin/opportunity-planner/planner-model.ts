// Shared state and derivations for the three-step event planner.
//
// Deliberately free of JSX and — more importantly — free of any date maths of
// its own. Every date this file reports comes back out of
// src/lib/opportunities/schedule.ts, which is the same expander both backends
// run when the plan is saved. That is what makes step 3's "This creates 14
// shifts" a promise instead of a guess: the preview and the saved rows are
// literally the same function call.

import { ZodError } from "zod";
import { expandSchedule, schoolDateOf } from "@/lib/opportunities/schedule";
import {
  CATEGORIES,
  DEFAULT_SHIFT_DURATION_MINUTES,
  DEFAULT_SHIFT_HOURS_VALUE,
  DEFAULT_SHIFT_LOCATION,
  MAX_SCHEDULE_SPAN_DAYS,
  type MonthlyOrdinal,
  type OpportunitySchedule,
  type ScheduledOccurrence,
  type SchoolDate,
  type ShiftTemplate,
} from "@/lib/types";
import { DEFAULT_OPPORTUNITY_COLOR } from "@/components/admin/opportunity-colors";
import { EVENT_ROLE_TEMPLATES, type EventKind, type EventRole } from "./event-role-templates";

export type ScheduleKind = OpportunitySchedule["kind"];
export type MonthlyMode = "day_of_month" | "weekday_of_month";

export const SCHEDULE_KIND_LABELS: { value: ScheduleKind; label: string; blurb: string }[] = [
  { value: "dates", label: "Specific dates", blurb: "Pick each day on the calendar." },
  { value: "daily", label: "Every day", blurb: "Runs every day (or every N days) until it ends." },
  { value: "weekly", label: "Every week", blurb: "Same weekdays, week after week." },
  { value: "monthly", label: "Every month", blurb: "The same day — or the same weekday — each month." },
];

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const ORDINAL_OPTIONS: { value: MonthlyOrdinal; label: string }[] = [
  { value: 1, label: "First" },
  { value: 2, label: "Second" },
  { value: 3, label: "Third" },
  { value: 4, label: "Fourth" },
  { value: -1, label: "Last" },
];

/** Everything the three steps collect, in one flat object. Flat on purpose:
 *  one `patch()` setter serves all three steps and there is no nested state to
 *  keep in sync. */
export interface PlannerDraft {
  // Step 1 — details
  name: string;
  welcomeMessage: string;
  category: string;
  defaultLocation: string;
  color: string;
  requiresSlip: boolean;
  eventKind: EventKind | "";
  roles: EventRole[];

  // Step 2 — the repeat rule
  kind: ScheduleKind;
  dates: SchoolDate[];
  startsOn: SchoolDate;
  endsOn: SchoolDate;
  interval: number;
  weekdays: number[];
  monthlyMode: MonthlyMode;
  dayOfMonth: number;
  ordinal: MonthlyOrdinal;
  weekday: number;

  // Step 2 — what every generated shift looks like
  description: string;
  details: string;
  startTime: string;
  durationMinutes: number;
  capacity: number;
  hoursValue: number;
  bonusHours: number;
}

/** Today at the school, not on the browser's clock. */
export function todaySchoolDate(): SchoolDate {
  return schoolDateOf(new Date());
}

/** A civil "YYYY-MM-DD" as a Date anchored at local noon — the only shape a
 *  DayPicker selection is ever converted through, so no timezone can push the
 *  day onto its neighbour. */
export function civilToLocalNoon(date: SchoolDate): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function localDateToCivil(date: Date): SchoolDate {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function emptyDraft(today: SchoolDate = todaySchoolDate()): PlannerDraft {
  const weekday = civilToLocalNoon(today).getDay();
  return {
    name: "",
    welcomeMessage: "",
    category: CATEGORIES[0],
    // Room 803 and two hours are what the ASB advisor actually schedules; every one
    // of these is still editable on the form.
    defaultLocation: DEFAULT_SHIFT_LOCATION,
    color: DEFAULT_OPPORTUNITY_COLOR,
    requiresSlip: false,
    eventKind: "",
    roles: [],

    kind: "dates",
    dates: [],
    startsOn: today,
    endsOn: today,
    interval: 1,
    weekdays: [weekday],
    monthlyMode: "day_of_month",
    dayOfMonth: Number(today.slice(8, 10)),
    ordinal: 1,
    weekday,

    description: "",
    details: "",
    startTime: "15:00",
    durationMinutes: DEFAULT_SHIFT_DURATION_MINUTES,
    capacity: 8,
    hoursValue: DEFAULT_SHIFT_HOURS_VALUE,
    bonusHours: 0,
  };
}

export function addStandardRoles(d: PlannerDraft): PlannerDraft {
  if (!d.eventKind) return d;
  return {
    ...d,
    roles: EVENT_ROLE_TEMPLATES[d.eventKind].map((preset) => ({
      ...buildTemplate(d), ...preset, hoursValue: preset.durationMinutes / 60,
    })),
  };
}

export function buildPlanShifts(d: PlannerDraft): {
  series: { template: ShiftTemplate; schedule: OpportunitySchedule } | null;
  shifts?: { startsAt: string; endsAt: string; template: ShiftTemplate }[];
} {
  const schedule = buildSchedule(d);
  if (d.roles.length === 0) return { series: { template: buildTemplate(d), schedule } };
  const shifts = d.roles.flatMap((template) => expandSchedule(schedule, template).map((occurrence) => ({
    startsAt: occurrence.startsAt,
    endsAt: occurrence.endsAt,
    template,
  })));
  return { series: null, shifts };
}

export function buildSchedule(d: PlannerDraft): OpportunitySchedule {
  switch (d.kind) {
    case "dates":
      return { kind: "dates", dates: [...d.dates].sort() };
    case "daily":
      return { kind: "daily", interval: d.interval, startsOn: d.startsOn, endsOn: d.endsOn };
    case "weekly":
      return {
        kind: "weekly",
        interval: d.interval,
        weekdays: [...new Set(d.weekdays)].sort((a, b) => a - b),
        startsOn: d.startsOn,
        endsOn: d.endsOn,
      };
    case "monthly":
      return d.monthlyMode === "day_of_month"
        ? {
            kind: "monthly",
            mode: "day_of_month",
            interval: d.interval,
            dayOfMonth: d.dayOfMonth,
            startsOn: d.startsOn,
            endsOn: d.endsOn,
          }
        : {
            kind: "monthly",
            mode: "weekday_of_month",
            interval: d.interval,
            ordinal: d.ordinal,
            weekday: d.weekday,
            startsOn: d.startsOn,
            endsOn: d.endsOn,
          };
  }
}

export function buildTemplate(d: PlannerDraft): ShiftTemplate {
  return {
    title: d.name.trim() || "Untitled shift",
    description: d.description.trim(),
    details: d.details.trim(),
    location: d.defaultLocation.trim() || DEFAULT_SHIFT_LOCATION,
    startTime: d.startTime,
    durationMinutes: d.durationMinutes,
    capacity: d.capacity,
    hoursValue: d.hoursValue,
    bonusHours: d.bonusHours,
  };
}

export interface SchedulePreview {
  dates: SchoolDate[];
  occurrences: (ScheduledOccurrence & { template?: ShiftTemplate })[];
  /** A sentence someone can act on, never a raw Zod issue. */
  error: string | null;
}

/**
 * The dates this draft will produce. `expandSchedule` is the shared save-path
 * engine and each occurrence carries its civil date, so previewing requires
 * only one expansion and cannot drift from what the save writes.
 */
export function previewSchedule(d: PlannerDraft): SchedulePreview {
  const empty: SchedulePreview = { dates: [], occurrences: [], error: null };
  if (d.kind === "dates" && d.dates.length === 0) {
    return { ...empty, error: "Pick at least one date on the calendar." };
  }
  if (d.kind !== "dates" && !d.endsOn) {
    return { ...empty, error: "Every repeat needs an end date — pick the last day this should run." };
  }
  if (d.kind === "weekly" && d.weekdays.length === 0) {
    return { ...empty, error: "Pick at least one weekday." };
  }
  if (d.roles.some((role) => !role.title.trim() || !role.location.trim())) {
    return { ...empty, error: "Give every role a name and location." };
  }
  if (d.roles.some((role) => !Number.isInteger(role.capacity) || role.capacity < 1 ||
    !Number.isFinite(role.hoursValue) || role.hoursValue < 0 ||
    !Number.isFinite(role.bonusHours) || role.bonusHours < 0)) {
    return { ...empty, error: "Give every role valid spots and credit." };
  }
  try {
    const schedule = buildSchedule(d);
    const occurrences = d.roles.length > 0
      ? d.roles.flatMap((role) => expandSchedule(schedule, role).map((occurrence) => ({ ...occurrence, template: role })))
      : expandSchedule(schedule, buildTemplate(d));
    occurrences.sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    if (occurrences.length === 0) {
      return { ...empty, error: "That rule doesn't land on any date in this range. Try a later end date." };
    }
    return { dates: [...new Set(occurrences.map((occurrence) => occurrence.date))], occurrences, error: null };
  } catch (e) {
    return { ...empty, error: friendlyScheduleError(e) };
  }
}

/** The one-school-year cap is a rule someone should understand, not a Zod
 *  issue string dumped on the page. */
export function friendlyScheduleError(e: unknown): string {
  const raw =
    e instanceof ZodError ? e.issues[0]?.message : e instanceof Error ? e.message : null;
  if (!raw) return "That schedule doesn't work yet.";
  if (raw.includes("one school year")) {
    return `A repeat can run for at most one school year — ${MAX_SCHEDULE_SPAN_DAYS} days from the first date. Bring the end date closer to the start.`;
  }
  if (raw.includes("must not be before")) {
    return "The end date is before the start date.";
  }
  if (raw.includes("real calendar date")) {
    return "Pick a real start and end date.";
  }
  return raw;
}

export function shiftCountLabel(n: number): string {
  if (n === 0) return "No shifts yet";
  return `This creates ${n} ${n === 1 ? "shift" : "shifts"}`;
}

export function durationLabel(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h} ${h === 1 ? "hour" : "hours"}`;
  return `${m} min`;
}

export function detailsComplete(d: PlannerDraft): boolean {
  return d.name.trim().length > 0 && d.defaultLocation.trim().length > 0;
}
