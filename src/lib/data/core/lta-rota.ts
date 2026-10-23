// Pure rules for the LTA rota (#173), mirrored by migration 0047. The rota says
// which table runs LTA in which school week (one table per week, week = ISO
// Monday). A slot is the concrete lunch date that week. LTAs earn no hours.
//
// Lunch day choice: LTAs run on the odd-schedule days, Tuesday first, Thursday
// as the fallback when Tuesday is marked skipped (minimum day, assembly). The
// even days (Wed/Fri) are never used, so every LTA gets the same lunch bell.

import { DataRejection } from "../errors";
import { isValidDay, validateWeekKey } from "./tables";

export const LTA_ROTA_ERRORS = {
  GZ190: { status: 400, message: "An actor is required." },
  GZ191: { status: 404, message: "That table doesn't exist." },
  GZ195: { status: 400, message: "Pick two different tables to swap." },
} as const;
export type LtaRotaErrorCode = keyof typeof LTA_ROTA_ERRORS;
export const ltaRotaRejection = (code: LtaRotaErrorCode) => new DataRejection(LTA_ROTA_ERRORS[code].status, LTA_ROTA_ERRORS[code].message);

export const MAX_SKIP_REASON = 200;

/** Candidate LTA days in preference order. weekday: 1 = Monday .. 5 = Friday. */
export const LTA_DAYS = [
  { weekday: 2, schedule: "odd" },
  { weekday: 4, schedule: "odd" },
] as const;

export interface LtaRotaEntry {
  /** ISO Monday. */
  weekStart: string;
  tableId: string;
}

export interface LtaSlot {
  tableId: string;
  weekStart: string;
  /** The lunch date, "YYYY-MM-DD". */
  date: string;
  schedule: "odd" | "even";
}

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Mirrors the lta_skip_dates CHECK: a real Monday-to-Friday date. */
export function validateSkipDay(day: unknown): asserts day is string {
  const dow = isValidDay(day) ? new Date(`${day}T00:00:00Z`).getUTCDay() : 0;
  if (!isValidDay(day) || dow < 1 || dow > 5) throw new DataRejection(400, "Skip day must be a weekday, YYYY-MM-DD.");
}

export function validateSkipReason(reason: unknown): string | null {
  if (reason == null) return null;
  const r = typeof reason === "string" ? reason.trim() : "";
  if (typeof reason !== "string" || r.length > MAX_SKIP_REASON) throw new DataRejection(400, `Reason must be ${MAX_SKIP_REASON} characters or fewer.`);
  return r || null;
}

export { validateWeekKey };

/** Rota weeks within fromWeek..toWeek (Mondays, inclusive) become dated slots, skipping marked days. */
export function generateLtaSlots(rota: readonly LtaRotaEntry[], skipDays: ReadonlySet<string>, fromWeek: string, toWeek: string): LtaSlot[] {
  const slots: LtaSlot[] = [];
  for (const entry of [...rota].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
    if (entry.weekStart < fromWeek || entry.weekStart > toWeek) continue;
    for (const { weekday, schedule } of LTA_DAYS) {
      const date = addDays(entry.weekStart, weekday - 1);
      if (skipDays.has(date)) continue;
      slots.push({ tableId: entry.tableId, weekStart: entry.weekStart, date, schedule });
      break;
    }
  }
  return slots;
}

/** Exchange two tables across every rota week >= fromWeek (default: all). Other weeks are untouched. */
export function swapRotaWeeks(rota: readonly LtaRotaEntry[], tableA: string, tableB: string, fromWeek?: string): LtaRotaEntry[] {
  return rota.map((r) => {
    if (fromWeek && r.weekStart < fromWeek) return { ...r };
    return { ...r, tableId: r.tableId === tableA ? tableB : r.tableId === tableB ? tableA : r.tableId };
  });
}

/** Sunday that closes the week starting `week` (a Monday key). */
export const weekEnd = (week: string) => addDays(week, 6);

/** Last week key the "next LTA" lookup scans: one year past `fromWeek`, a finite date bound. */
export const nextLtaHorizon = (fromWeek: string) => addDays(fromWeek, 364);

/** The table's first slot dated on or after `today`, or null. */
export function nextLtaSlot(slots: readonly LtaSlot[], tableId: string, today: string): LtaSlot | null {
  return slots.filter((s) => s.tableId === tableId && s.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
}
