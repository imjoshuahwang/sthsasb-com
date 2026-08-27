// Semester boundaries for hours. Hours DO NOT carry over between semesters.
//
// Semester 1 (Fall): August -> mid-December, ends right after final exams,
// just before Winter Break.
// Semester 2 (Spring): early January -> June.
//
// For storage and tracking we use the clean calendar boundary the school
// described: Dec 31 / Jan 1. Anything dated Jul-Dec is Fall; Jan-Jun is Spring.
// That keeps bucketing unambiguous without needing the exact finals date each
// year, and it never splits a single semester across two buckets.

export interface Semester {
  id: string;        // "F26" | "S27" — stable key used in data + URLs
  label: string;     // "Fall 2026"
  shortLabel: string; // "Fall '26"
  /** School year this semester belongs to, e.g. "2026-27". */
  schoolYear: string;
  startsAt: string;  // ISO date, inclusive
  endsAt: string;    // ISO date, inclusive
}

const FALL_START_MONTH = 7; // July (index 6) -> month number 7

export function semesterForDate(date: Date | string): Semester {
  const d = typeof date === "string" ? parseLoose(date) : date;
  const year = d.getFullYear();
  const month = d.getMonth() + 1; // 1-12
  return month >= FALL_START_MONTH ? fall(year) : spring(year);
}

export function fall(year: number): Semester {
  const yy = String(year).slice(2);
  return {
    id: `F${yy}`,
    label: `Fall ${year}`,
    shortLabel: `Fall '${yy}`,
    schoolYear: `${year}-${String(year + 1).slice(2)}`,
    startsAt: `${year}-07-01`,
    endsAt: `${year}-12-31`,
  };
}

export function spring(year: number): Semester {
  const yy = String(year).slice(2);
  return {
    id: `S${yy}`,
    label: `Spring ${year}`,
    shortLabel: `Spring '${yy}`,
    schoolYear: `${year - 1}-${yy}`,
    startsAt: `${year}-01-01`,
    endsAt: `${year}-06-30`,
  };
}

/** The semester we are in right now. Everything student-facing defaults here. */
export function currentSemester(now: Date = new Date()): Semester {
  return semesterForDate(now);
}

export function semesterById(id: string): Semester | null {
  const m = /^([FS])(\d{2})$/.exec(id.trim().toUpperCase());
  if (!m) return null;
  const year = 2000 + Number(m[2]);
  return m[1] === "F" ? fall(year) : spring(year);
}

/** True when an ISO timestamp falls inside the semester. */
export function isInSemester(iso: string, sem: Semester): boolean {
  const day = iso.slice(0, 10);
  return day >= sem.startsAt && day <= sem.endsAt;
}

/** Newest-first list of semesters that actually contain data, plus the current one. */
export function semestersFromDates(isoDates: string[], now: Date = new Date()): Semester[] {
  const byId = new Map<string, Semester>();
  const cur = currentSemester(now);
  byId.set(cur.id, cur);
  for (const iso of isoDates) {
    if (!iso) continue;
    const s = semesterForDate(iso);
    byId.set(s.id, s);
  }
  return [...byId.values()].sort((a, b) => (a.startsAt < b.startsAt ? 1 : -1));
}

/** Accepts "2026-08-25", ISO timestamps, and "08/25/2026". */
function parseLoose(value: string): Date {
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value.trim());
  if (us) return new Date(Number(us[3]), Number(us[1]) - 1, Number(us[2]));
  const ymd = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (ymd) return new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
  return new Date(value);
}
