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
 * A shift on a school day: `dayOffset` Pacific calendar days from today at
 * `startHourPacific` (fractional hours), never on a weekend. A weekend date
 * rolls forward to Monday for future offsets and back to Friday for today
 * or the past, so past stays past and future stays future.
 */
export function seedSchoolShift(
  dayOffset: number, startHourPacific: number, durationHours: number, now: Date = new Date(),
): { startsAt: string; endsAt: string } {
  const t = zoneParts(now.getTime());
  const day = new Date(Date.UTC(t.y, t.mo - 1, t.d + dayOffset));
  const dow = day.getUTCDay();
  if (dow === 6) day.setUTCDate(day.getUTCDate() + (dayOffset > 0 ? 2 : -1));
  if (dow === 0) day.setUTCDate(day.getUTCDate() + (dayOffset > 0 ? 1 : -2));
  const start = pacificWallToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), startHourPacific);
  return { startsAt: new Date(start).toISOString(), endsAt: new Date(start + durationHours * HOUR_MS).toISOString() };
}

/** ISO time `hours` before `now`. */
export function hoursAgo(hours: number, now: Date = new Date()): string {
  return new Date(now.getTime() - hours * HOUR_MS).toISOString();
}
