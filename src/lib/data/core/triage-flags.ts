// Pure odd-request flags for the hours-request triage deck (#194). Warn-only:
// a flag never blocks approve or deny, it just lets the advisor decide at a
// glance. No I/O; the mock and Supabase triage reads both feed this, so the
// two backends cannot disagree about what is suspicious.
//
// An hours request carries no structured activity date or event (adding one
// would be a schema change), so the claimed date is read from the free text
// the student wrote. A request that names no date is never future_or_old and
// is matched to a shift by recency instead.

import type { HoursEntry, HoursRequest, Opportunity, ResolvedSignup, TriageFlag } from "../../types";
import { schoolDateOf } from "../../opportunities";
import { schoolYearOfDate } from "./school-calendar";

export type { TriageFlag };

/** One shift the student is (or was) signed up for. */
export interface TriageFlagShift {
  date: string; // YYYY-MM-DD, school-local
  lengthHours: number;
}

/** No app_settings key exists for a daily cap; staff can add one later. */
export const DEFAULT_DAILY_HOURS_CAP = 8;
const DUPLICATE_WINDOW_DAYS = 30;
const RECENT_SHIFT_DAYS = 14;
const SIMILARITY = 0.8;
const DAY_MS = 86_400_000;

export interface TriageFlagContext {
  /** School-local today, YYYY-MM-DD. */
  today: string;
  /** app_settings school_year ("2026-27"); defaults to the year containing today. */
  schoolYear?: string;
  dailyCapHours?: number;
  /** This student's other requests (any status). */
  requests: HoursRequest[];
  /** This student's hours entries. */
  entries: HoursEntry[];
  /** This student's active signups, as dated shifts. */
  shifts: TriageFlagShift[];
}

const pad = (n: number) => String(n).padStart(2, "0");
const validDay = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

// "1/2 hour", "3/4 of the shift": a fraction, not a date. Only a proper
// fraction with a small denominator counts, so "the 10/14 shift" is a date.
const MAX_FRACTION_DENOMINATOR = 8;
const FRACTION_UNIT = /^\s*(?:of\b|an?\s+hour|hours?\b|hrs?\b|h\b|minutes?\b|mins?\b|shifts?\b)/i;

/** The activity date a student wrote in free text ("2026-10-14", "10/14",
 *  "10/14/26"), or null. A bare M/D is the most recent such day on or before
 *  `createdAt` (Dec 20 filed in January is last year's). M/D followed by a
 *  unit or "of" is a fraction and is skipped. */
export function parseClaimedDate(text: string, createdAt: string): string | null {
  const iso = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso && validDay(+iso[1], +iso[2], +iso[3])) return iso[0];
  for (const us of text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?\b/g)) {
    const m = +us[1];
    const d = +us[2];
    if (!us[3] && m < d && d <= MAX_FRACTION_DENOMINATOR
      && FRACTION_UNIT.test(text.slice(us.index + us[0].length))) continue;
    if (us[3]) {
      const y = us[3].length === 2 ? 2000 + +us[3] : +us[3];
      return validDay(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
    }
    const filed = createdAt.slice(0, 10);
    const year = +filed.slice(0, 4);
    const thisYear = `${year}-${pad(m)}-${pad(d)}`;
    const y = thisYear > filed ? year - 1 : year;
    return validDay(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
  }
  return null;
}

const claimedDateOf = (r: HoursRequest) =>
  parseClaimedDate(`${r.justification} ${r.voucherNote ?? ""}`, r.createdAt);

const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
function similar(a: string, b: string): boolean {
  const ta = tokens(a);
  const tb = tokens(b);
  if (ta.size === 0 || tb.size === 0) return false;
  let shared = 0;
  for (const t of ta) if (tb.has(t)) shared += 1;
  return shared / (ta.size + tb.size - shared) >= SIMILARITY;
}

const withinWindow = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) <= DUPLICATE_WINDOW_DAYS * DAY_MS;

function isDuplicate(req: HoursRequest, claimed: string | null, ctx: TriageFlagContext): boolean {
  for (const other of ctx.requests) {
    if (other.id === req.id || other.status === "denied") continue;
    const otherDate = claimedDateOf(other);
    if (claimed && otherDate === claimed) return true;
    if (other.hours === req.hours && withinWindow(other.createdAt, req.createdAt)
      && similar(other.justification, req.justification)) return true;
  }
  for (const e of ctx.entries) {
    if (e.voidedAt || e.hours !== req.hours) continue;
    if (claimed && schoolDateOf(e.createdAt) === claimed) return true;
    if (e.note && withinWindow(e.createdAt, req.createdAt) && similar(e.note, req.justification)) return true;
  }
  return false;
}

/** The flags one pending request trips, in a fixed order; [] when clean. */
export function flagHoursRequest(req: HoursRequest, ctx: TriageFlagContext): TriageFlag[] {
  const flags: TriageFlag[] = [];
  const claimed = claimedDateOf(req);
  const onDay = claimed ? ctx.shifts.filter((s) => s.date === claimed) : [];

  if (isDuplicate(req, claimed, ctx)) flags.push("duplicate");

  const cap = ctx.dailyCapHours ?? DEFAULT_DAILY_HOURS_CAP;
  const longest = onDay.reduce((m, s) => Math.max(m, s.lengthHours), 0);
  const shiftLimit = longest > 0 ? Math.max(longest * 1.5, longest + 1) : Infinity;
  if (req.hours > cap || req.hours > shiftLimit) flags.push("large");

  if (claimed) {
    const year = ctx.schoolYear ?? schoolYearOfDate(ctx.today);
    const start = Number(year.slice(0, 4));
    if (claimed > ctx.today || claimed < `${start}-07-01` || claimed >= `${start + 1}-07-01`) {
      flags.push("future_or_old");
    }
  }

  const matched = claimed
    ? onDay.length > 0
    : ctx.shifts.some((s) => {
        const ago = dayNumber(req.createdAt.slice(0, 10)) - dayNumber(s.date);
        return ago >= 0 && ago <= RECENT_SHIFT_DAYS;
      });
  if (!matched) flags.push("no_shift_match");

  return flags;
}

export interface TriageFlagBatch {
  today: string;
  schoolYear?: string;
  dailyCapHours?: number;
  /** Every request for the students involved (pending and resolved). */
  allRequests: HoursRequest[];
  /** Hours entries for the students involved. */
  entries: HoursEntry[];
  /** Lowercase student email -> that student's shifts. */
  shiftsByEmail: Map<string, TriageFlagShift[]>;
}

function groupByEmail<T extends { studentEmail: string }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) {
    const k = r.studentEmail.trim().toLowerCase();
    const list = out.get(k);
    if (list) list.push(r);
    else out.set(k, [r]);
  }
  return out;
}

/** Flags for a whole queue from already-loaded rows: request id -> flags.
 *  Requests with no flags are left out of the map. */
export function flagHoursRequests(pending: HoursRequest[], batch: TriageFlagBatch): Map<string, TriageFlag[]> {
  const requests = groupByEmail(batch.allRequests);
  const entries = groupByEmail(batch.entries);
  const out = new Map<string, TriageFlag[]>();
  for (const req of pending) {
    const key = req.studentEmail.trim().toLowerCase();
    const flags = flagHoursRequest(req, {
      today: batch.today, schoolYear: batch.schoolYear, dailyCapHours: batch.dailyCapHours,
      requests: requests.get(key) ?? [], entries: entries.get(key) ?? [],
      shifts: batch.shiftsByEmail.get(key) ?? [],
    });
    if (flags.length > 0) out.set(req.id, flags);
  }
  return out;
}

/** Student shifts from the opportunity and signup rows the deck already
 *  loaded, so flagging costs no extra query. Cancelled and removed signups
 *  are not shifts. */
export function shiftsByEmailOf(
  opportunities: Opportunity[], signupsByOpportunity: Map<string, ResolvedSignup[]>,
): Map<string, TriageFlagShift[]> {
  const out = new Map<string, TriageFlagShift[]>();
  for (const o of opportunities) {
    const shift = { date: schoolDateOf(o.startsAt), lengthHours: (Date.parse(o.endsAt) - Date.parse(o.startsAt)) / 3_600_000 };
    for (const su of signupsByOpportunity.get(o.id) ?? []) {
      if (su.state !== "active") continue;
      const key = su.studentEmail.trim().toLowerCase();
      const list = out.get(key);
      if (list) list.push(shift);
      else out.set(key, [shift]);
    }
  }
  return out;
}

/** The "flags seen" note on the extra audit row written when a flagged request is approved. */
export const flagsAuditNote = (flags: readonly TriageFlag[]) => `Approved with flags: ${flags.join(", ")}`;
