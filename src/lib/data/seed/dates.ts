// Seed shifts are dated relative to "now" so the mock backend (localhost and
// Vercel previews) never runs out of upcoming events. Offsets are whole UTC
// days from today; day 0 is today (it may be partly over by the time you look).

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export function seedShift(
  dayOffset: number, startHourUtc: number, durationHours: number, now: Date = new Date(),
): { startsAt: string; endsAt: string } {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = midnight + dayOffset * DAY_MS + startHourUtc * HOUR_MS;
  return {
    startsAt: new Date(start).toISOString(),
    endsAt: new Date(start + durationHours * HOUR_MS).toISOString(),
  };
}

const SCHOOL_TZ = "America/Los_Angeles";

function zoneParts(ms: number): { y: number; mo: number; d: number; h: number; mi: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SCHOOL_TZ, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return { y: n("year"), mo: n("month"), d: n("day"), h: n("hour"), mi: n("minute") };
}

/** Pacific wall-clock time to UTC ms (two passes settle the DST offset). */
function pacificWallToUtc(y: number, mo: number, d: number, hour: number): number {
  const wall = Date.UTC(y, mo - 1, d) + hour * HOUR_MS;
  let utc = wall;
  for (let i = 0; i < 2; i++) {
    const p = zoneParts(utc);
    utc += wall - Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi);
  }
  return utc;
}

/**
 * A shift on a school day: `schoolDayOffset` school days (Mon-Fri, Pacific)
 * from today at `startHourPacific` (fractional hours). Day 0 is today, or the
 * last Friday when today is a weekend. Counting school days rather than
 * calendar days means distinct offsets always land on distinct days.
 */
export function seedSchoolShift(
  schoolDayOffset: number, startHourPacific: number, durationHours: number, now: Date = new Date(),
): { startsAt: string; endsAt: string } {
  const t = zoneParts(now.getTime());
  const day = new Date(Date.UTC(t.y, t.mo - 1, t.d));
  while (day.getUTCDay() === 0 || day.getUTCDay() === 6) day.setUTCDate(day.getUTCDate() - 1);
  const step = schoolDayOffset < 0 ? -1 : 1;
  for (let left = Math.abs(schoolDayOffset); left > 0;) {
    day.setUTCDate(day.getUTCDate() + step);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) left--;
  }
  const start = pacificWallToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), startHourPacific);
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(start + durationHours * HOUR_MS).toISOString() };
}

/** ISO time `hours` before `now`. */
export function hoursAgo(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() - hours * HOUR_MS).toISOString();
}
