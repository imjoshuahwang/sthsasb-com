// Shared state and derivations for the three-step event planner.
//
// Deliberately free of JSX and — more importantly — free of any date maths of
// its own. Every date this file reports comes back out of
// src/lib/opportunities/schedule.ts, which is the same expander both backends
// run when the plan is saved. That is what makes step 3's "This creates 14
// shifts" a promise instead of a guess: the preview and the saved rows are
// literally the same function call.

import { z, ZodError } from "zod";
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
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";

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
    // Room 803 and two hours are what Mr. Pham actually schedules; every one
    // of these is still editable on the form.
    defaultLocation: DEFAULT_SHIFT_LOCATION,
    color: OPPORTUNITY_COLORS[0].hex,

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
    startTime: "15:00",
    durationMinutes: DEFAULT_SHIFT_DURATION_MINUTES,
    capacity: 8,
    hoursValue: DEFAULT_SHIFT_HOURS_VALUE,
    bonusHours: 0,
  };
}

/** Browser-local only: this draft never leaves the device or becomes an event. */
export const PLANNER_DRAFT_STORAGE_KEY = "asb:admin:new-event-planner-draft";
export const PLANNER_DRAFT_STORAGE_VERSION = 1;

export interface PlannerDraftRecovery {
  draft: PlannerDraft;
  step: number;
}

const schoolDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}, "Expected a real calendar date");

const timeSchema = z.string().regex(/^\d{2}:\d{2}$/).refine((value) => {
  const [hours, minutes] = value.split(":").map(Number);
  return hours < 24 && minutes < 60;
}, "Expected a valid time");

const plannerDraftSchema = z.object({
  name: z.string().max(500),
  welcomeMessage: z.string().max(5_000),
  category: z.string().max(200),
  defaultLocation: z.string().max(500),
  color: z.string().max(100),
  kind: z.enum(["dates", "daily", "weekly", "monthly"]),
  dates: z.array(schoolDateSchema).max(366),
  startsOn: schoolDateSchema,
  endsOn: schoolDateSchema,
  interval: z.number().finite().int().min(1).max(366),
  weekdays: z.array(z.number().finite().int().min(0).max(6)).max(7),
  monthlyMode: z.enum(["day_of_month", "weekday_of_month"]),
  dayOfMonth: z.number().finite().int().min(1).max(31),
  ordinal: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
  weekday: z.number().finite().int().min(0).max(6),
  description: z.string().max(5_000),
  startTime: timeSchema,
  durationMinutes: z.number().finite().int().min(1).max(1_440),
  capacity: z.number().finite().int().min(1).max(10_000),
  hoursValue: z.number().finite().min(0).max(10_000),
  bonusHours: z.number().finite().min(0).max(10_000),
});

const plannerDraftRecoverySchema = z.object({
  version: z.literal(PLANNER_DRAFT_STORAGE_VERSION),
  draft: plannerDraftSchema,
  step: z.number().finite().int().min(0).max(2),
});

function restoredStep(draft: PlannerDraft, step: number): number {
  if (!detailsComplete(draft)) return 0;
  if (step === 2 && previewSchedule(draft).error !== null) return 1;
  return step;
}

/** Converts a recovery record to a versioned JSON payload without browser APIs. */
export function serializePlannerDraftRecovery(recovery: PlannerDraftRecovery): string {
  return JSON.stringify({
    version: PLANNER_DRAFT_STORAGE_VERSION,
    draft: recovery.draft,
    step: recovery.step,
  });
}

/** Invalid, stale, or unsafe browser data is ignored rather than partially merged. */
export function restorePlannerDraftRecovery(raw: string | null): PlannerDraftRecovery | null {
  if (!raw) return null;
  try {
    const parsed = plannerDraftRecoverySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const draft = parsed.data.draft as PlannerDraft;
    return { draft, step: restoredStep(draft, parsed.data.step) };
  } catch {
    return null;
  }
}

type PlannerDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Storage failures (including private browsing) intentionally leave the planner usable. */
export function readPlannerDraftRecovery(storage: PlannerDraftStorage): PlannerDraftRecovery | null {
  try {
    return restorePlannerDraftRecovery(storage.getItem(PLANNER_DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writePlannerDraftRecovery(storage: PlannerDraftStorage, recovery: PlannerDraftRecovery): boolean {
  try {
    storage.setItem(PLANNER_DRAFT_STORAGE_KEY, serializePlannerDraftRecovery(recovery));
    return true;
  } catch {
    return false;
  }
}

export function clearPlannerDraftRecovery(storage: PlannerDraftStorage): boolean {
  try {
    storage.removeItem(PLANNER_DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Coordinates a clear with the passive React persistence effect. A successful
 * save can resolve before an already-scheduled effect runs; that stale effect
 * must consume this guard instead of recreating the recovered draft. */
export function createPlannerDraftRecoveryPersistence() {
  let skipNextPersist = false;
  return {
    persist(storage: PlannerDraftStorage, recovery: PlannerDraftRecovery): boolean {
      if (skipNextPersist) {
        skipNextPersist = false;
        return false;
      }
      return writePlannerDraftRecovery(storage, recovery);
    },
    clear(storage: PlannerDraftStorage): boolean {
      skipNextPersist = true;
      return clearPlannerDraftRecovery(storage);
    },
  };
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
  occurrences: ScheduledOccurrence[];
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
  try {
    const schedule = buildSchedule(d);
    const occurrences = expandSchedule(schedule, buildTemplate(d));
    if (occurrences.length === 0) {
      return { ...empty, error: "That rule doesn't land on any date in this range. Try a later end date." };
    }
    return { dates: occurrences.map((occurrence) => occurrence.date), occurrences, error: null };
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
