// Weekly repeats for opportunities. Lives outside the server-action module
// because Next.js only allows async exports from a "use server" file, and this
// is a pure function that the create form also wants to call for its preview.
/** A weekly repeat that would produce more rows than this is a mistake, not a plan. */
export const MAX_OCCURRENCES = 60;

/**
 * Expand a first occurrence into a weekly series.
 *
 * `weekdays` is 0-6 (Sunday first). The first occurrence is always included
 * even if its own weekday isn't in the list — "starts Thursday, then every
 * Tuesday" is a real thing people mean. Duration is preserved from the first
 * occurrence rather than recomputed, so a shift that crosses midnight keeps
 * crossing midnight.
 */
export function expandOccurrences(
  startsAtIso: string,
  endsAtIso: string,
  weekdays: number[],
  untilDate: string | null,
): { startsAt: string; endsAt: string }[] {
  const first = { startsAt: startsAtIso, endsAt: endsAtIso };
  if (weekdays.length === 0 || !untilDate) return [first];

  const start = new Date(startsAtIso);
  const durationMs = new Date(endsAtIso).getTime() - start.getTime();
  // Inclusive of the whole `untilDate` day, in the viewer's own terms.
  const until = new Date(`${untilDate}T23:59:59`);
  if (Number.isNaN(until.getTime()) || until.getTime() <= start.getTime()) return [first];

  const out = [first];
  const cursor = new Date(start);
  const seen = new Set([start.toISOString()]);

  cursor.setDate(cursor.getDate() + 1);
  while (cursor.getTime() <= until.getTime() && out.length <= MAX_OCCURRENCES) {
    if (weekdays.includes(cursor.getDay())) {
      const occStart = new Date(cursor);
      occStart.setHours(start.getHours(), start.getMinutes(), start.getSeconds(), 0);
      const iso = occStart.toISOString();
      if (!seen.has(iso)) {
        seen.add(iso);
        out.push({ startsAt: iso, endsAt: new Date(occStart.getTime() + durationMs).toISOString() });
      }
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}
