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
