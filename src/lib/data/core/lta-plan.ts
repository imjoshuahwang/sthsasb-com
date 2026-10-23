// Pure rules for the LTA plan card (#174). Shared by the mock and Supabase
// backends and mirrored by migration 9999. The rota supplies each LTA date.
// Members plan before that day and may recap from that day on. LTAs earn no hours: nothing here
// touches an hours table.

import { DataRejection } from "../errors";
import { isValidDay, validateWeekKey } from "./tables";

export const LTA_PLAN_ERRORS = {
  GZ196: { status: 403, message: "Only a member of that table can do that." },
  GZ197: { status: 409, message: "The LTA day has arrived, so the plan is closed." },
  GZ198: { status: 409, message: "The recap opens on the LTA day." },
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

/** Mondays touched by a bounded date range. */
export function weeksInRange(from: string, to: string): string[] {
  if (!isValidDay(from) || !isValidDay(to) || to < from) throw new DataRejection(400, "Pick a valid date range.");
  if ((dayMs(to) - dayMs(from)) / DAY_MS > MAX_LIST_DAYS) throw new DataRejection(400, `Pick a range of at most ${MAX_LIST_DAYS} days.`);
  const first = addDays(from, -((new Date(dayMs(from)).getUTCDay() + 6) % 7));
  const weeks: string[] = [];
  for (let w = first; w <= to; w = addDays(w, 7)) weeks.push(w);
  return weeks;
}

/** The rota owns the date; an absent saved row is a missing plan. */
export function entryOf(
  tableId: string, weekStart: string, ltaDate: string,
  row: { plan: LtaPlan | null; recap: string[] | null; updatedBy: string; updatedAt: string } | undefined,
  today: string,
): LtaPlanEntry {
  validateWeekKey(weekStart);
  return { tableId, weekStart, ltaDate, plan: row?.plan ?? null, recap: row?.recap ?? null,
    updatedBy: row?.updatedBy ?? null, updatedAt: row?.updatedAt ?? null,
    overdue: ltaPlanOverdue(ltaDate, today, Boolean(row?.plan)) };
}
