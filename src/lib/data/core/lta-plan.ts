// Pure rules for the LTA plan card (#174). Shared by the mock and Supabase
// backends and mirrored by migration 0054. A table's LTA for a week has a date
// (Friday unless the table moved it within the week). Members plan up to and on
// that day and may recap from that day on. LTAs earn no hours: nothing here
// touches an hours table.

import { DataRejection } from "../errors";
import { isValidDay, validateWeekKey } from "./tables";

export const LTA_PLAN_ERRORS = {
  GZ195: { status: 403, message: "Only a member of that table can do that." },
  GZ196: { status: 409, message: "That LTA day has passed, so the plan is closed." },
  GZ197: { status: 409, message: "The recap opens on the LTA day." },
} as const;
export type LtaPlanErrorCode = keyof typeof LTA_PLAN_ERRORS;

export const ltaPlanRejection = (code: LtaPlanErrorCode) => new DataRejection(LTA_PLAN_ERRORS[code].status, LTA_PLAN_ERRORS[code].message);

export const MAX_PLAN_FIELD = 80;
export const MAX_PLAN_NOTES = 280;
export const MAX_RECAP_LINES = 3;
export const MAX_RECAP_LINE = 120;
/** Days a `list` may span, so a bad range cannot fan out. */
export const MAX_LIST_DAYS = 120;

const DAY_MS = 86_400_000;
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => toDay(dayMs(day) + n * DAY_MS);

export interface LtaPlan {
  activity: string;
  speakers: string;
  music: string;
  games: string;
  space: string;
  notes: string;
}

export interface LtaPlanEntry {
  tableId: string;
  /** ISO Monday of the LTA's week. */
  weekStart: string;
  /** The LTA day, school-local "YYYY-MM-DD". */
  ltaDate: string;
  plan: LtaPlan | null;
  /** 1 to 3 short lines, or null. */
  recap: string[] | null;
  updatedBy: string | null;
  updatedAt: string | null;
  /** No plan and today is the day before the LTA or later. */
  overdue: boolean;
}

/** The default LTA day of a week: its Friday. */
export const defaultLtaDate = (weekStart: string) => addDays(weekStart, 4);

/** `ltaDate` must sit in Monday..Friday of its week; defaults to Friday. */
export function resolveLtaDate(weekStart: string, ltaDate: string | null | undefined): string {
  validateWeekKey(weekStart);
  if (ltaDate == null) return defaultLtaDate(weekStart);
  if (!isValidDay(ltaDate) || ltaDate < weekStart || ltaDate > defaultLtaDate(weekStart)) {
    throw new DataRejection(400, "The LTA day must be a weekday of that week.");
  }
  return ltaDate;
}

export function ltaPlanOverdue(ltaDate: string, today: string, hasPlan: boolean): boolean {
  return !hasPlan && today >= addDays(ltaDate, -1);
}

// Plain text: control characters out, one line per field (notes keep newlines).
const clean = (v: unknown, multiline: boolean) =>
  (typeof v === "string" ? v : "")
    .replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]+/g, multiline ? "" : " ")
    .trim();

function capped(v: unknown, max: number, label: string, multiline = false): string {
  const s = clean(v, multiline);
  if (s.length > max) throw new DataRejection(400, `${label} can be at most ${max} characters.`);
  return s;
}

/** Normalized plan, or a 400. Activity is the one required field. */
export function validateLtaPlan(raw: Partial<LtaPlan> | null | undefined): LtaPlan {
  const p = raw ?? {};
  const plan: LtaPlan = {
    activity: capped(p.activity, MAX_PLAN_FIELD, "Activity"),
    speakers: capped(p.speakers, MAX_PLAN_FIELD, "Speakers"),
    music: capped(p.music, MAX_PLAN_FIELD, "Music"),
    games: capped(p.games, MAX_PLAN_FIELD, "Games"),
    space: capped(p.space, MAX_PLAN_FIELD, "Space"),
    notes: capped(p.notes, MAX_PLAN_NOTES, "Notes", true),
  };
  if (!plan.activity) throw new DataRejection(400, "Say what the table is doing.");
  return plan;
}

/** Non-blank trimmed lines, at most 3; null when none (clears the recap). */
export function validateLtaRecap(lines: unknown): string[] | null {
  if (!Array.isArray(lines)) throw new DataRejection(400, "The recap is a list of short lines.");
  const out = lines.map((l) => capped(l, MAX_RECAP_LINE, "A recap line")).filter(Boolean);
  if (out.length > MAX_RECAP_LINES) throw new DataRejection(400, `The recap can be at most ${MAX_RECAP_LINES} lines.`);
  return out.length ? out : null;
}

/** Mondays whose LTA day (default Friday) can fall in from..to, inclusive. Throws a 400 on a bad or oversized range. */
export function weeksInRange(from: string, to: string): string[] {
  if (!isValidDay(from) || !isValidDay(to) || to < from) throw new DataRejection(400, "Pick a valid date range.");
  if ((dayMs(to) - dayMs(from)) / DAY_MS > MAX_LIST_DAYS) throw new DataRejection(400, `Pick a range of at most ${MAX_LIST_DAYS} days.`);
  const first = addDays(from, -((new Date(dayMs(from)).getUTCDay() + 6) % 7));
  const weeks: string[] = [];
  for (let w = first; w <= to; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

/** One entry per table per week, in range by its LTA day. `rows` are saved plans/recaps. */
export function planEntries(
  tableIds: readonly string[],
  rows: readonly { tableId: string; weekStart: string; ltaDate: string; plan: LtaPlan | null; recap: string[] | null; updatedBy: string; updatedAt: string }[],
  from: string,
  to: string,
  today: string,
): LtaPlanEntry[] {
  const out: LtaPlanEntry[] = [];
  for (const weekStart of weeksInRange(from, to)) {
    for (const tableId of tableIds) {
      const r = rows.find((x) => x.tableId === tableId && x.weekStart === weekStart);
      const ltaDate = r?.ltaDate ?? defaultLtaDate(weekStart);
      if (ltaDate < from || ltaDate > to) continue;
      out.push(entryOf(tableId, weekStart, r, today));
    }
  }
  return out;
}

export function entryOf(
  tableId: string,
  weekStart: string,
  r: { ltaDate: string; plan: LtaPlan | null; recap: string[] | null; updatedBy: string; updatedAt: string } | undefined,
  today: string,
): LtaPlanEntry {
  const ltaDate = r?.ltaDate ?? defaultLtaDate(weekStart);
  return {
    tableId,
    weekStart,
    ltaDate,
    plan: r?.plan ?? null,
    recap: r?.recap ?? null,
    updatedBy: r?.updatedBy ?? null,
    updatedAt: r?.updatedAt ?? null,
    overdue: ltaPlanOverdue(ltaDate, today, Boolean(r?.plan)),
  };
}
