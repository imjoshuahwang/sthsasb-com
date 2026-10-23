// Pure grade-band rules (#202). Shared by the mock and Supabase backends and
// mirrored by valid_grade_bands() in migration 0042, so a list one side
// accepts the other accepts too.

import { DataRejection } from "../errors";

export type GradeBand = { min_hours: number; letter: string };
export type GradeForecast = { current: string | null; next: string | null; hoursToNext: number | null };

export const MAX_GRADE_BANDS = 12;
export const MAX_BAND_HOURS = 500;
export const MAX_BAND_LETTER = 3;

/** Throws a DataRejection whose message tells staff what to fix. */
export function validateGradeBands(value: unknown): asserts value is GradeBand[] {
  const bad = (msg: string) => new DataRejection(400, msg);
  if (!Array.isArray(value)) throw bad("Grade bands must be a list.");
  if (value.length > MAX_GRADE_BANDS) throw bad(`Use at most ${MAX_GRADE_BANDS} grade bands.`);
  const letters = new Set<string>();
  let prev = -Infinity;
  for (const [i, band] of value.entries()) {
    const row = `Band ${i + 1}`;
    if (typeof band !== "object" || band === null || Array.isArray(band)) throw bad(`${row} needs hours and a letter.`);
    const { min_hours: hours, letter } = band as Record<string, unknown>;
    if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0 || hours > MAX_BAND_HOURS) {
      throw bad(`${row}: hours must be a number from 0 to ${MAX_BAND_HOURS}.`);
    }
    if (typeof letter !== "string" || letter.trim() !== letter || letter.length < 1 || letter.length > MAX_BAND_LETTER) {
      throw bad(`${row}: the grade must be 1 to ${MAX_BAND_LETTER} characters.`);
    }
    if (hours <= prev) throw bad(`Bands must ascend: ${row} needs more hours than the band before it.`);
    if (letters.has(letter)) throw bad(`Each grade can appear only once: ${letter} is repeated.`);
    letters.add(letter);
    prev = hours;
  }
}

/** The stored bands, or none when unset or invalid (the forecast line then hides). */
export function gradeBandsOf(settings: { grade_bands?: unknown }): GradeBand[] {
  const v = settings.grade_bands;
  try {
    validateGradeBands(v);
    return v;
  } catch {
    return [];
  }
}

const round = (n: number) => Math.round(n * 100) / 100;

/** The grade `totalHours` earns and the hours to the next band. Bands must be ascending. Null with no bands. */
export function forecastGrade(totalHours: number, bands: readonly GradeBand[]): GradeForecast | null {
  if (bands.length === 0) return null;
  const earned = bands.filter((b) => totalHours >= b.min_hours);
  const next = bands[earned.length] ?? null;
  return {
    current: earned.at(-1)?.letter ?? null,
    next: next?.letter ?? null,
    hoursToNext: next ? round(next.min_hours - totalHours) : null,
  };
}

const an = (letter: string) => (/^[AEFHILMNORSX]/i.test(letter) ? "an" : "a");

/** "B now, 4 hrs to an A" | "A, you're set" | null when no bands are set. */
export function gradeForecastLine(totalHours: number, bands: readonly GradeBand[]): string | null {
  const f = forecastGrade(totalHours, bands);
  if (!f) return null;
  if (f.next === null || f.hoursToNext === null) return `${f.current}, you're set`;
  const to = `${f.hoursToNext} ${f.hoursToNext === 1 ? "hr" : "hrs"} to ${an(f.next)} ${f.next}`;
  return f.current ? `${f.current} now, ${to}` : to;
}
