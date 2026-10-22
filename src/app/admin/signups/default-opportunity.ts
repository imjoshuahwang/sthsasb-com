import { SCHOOL_TIME_ZONE } from "@/lib/types/schedule";

const dayFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});
const schoolDay = (d: Date) => dayFmt.format(d); // YYYY-MM-DD, sorts lexically

/** Default signups selection: first event today (school time), else the next
 *  upcoming, else the most recent past. Order of `items` does not matter. */
export function pickDefaultOpportunity(
  items: readonly { id: string; startsAt: string }[],
  now: Date = new Date(),
): string | undefined {
  const today = schoolDay(now);
  const sorted = [...items].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const day = (o: { startsAt: string }) => schoolDay(new Date(o.startsAt));
  return (
    sorted.find((o) => day(o) === today) ??
    sorted.find((o) => day(o) > today) ??
    sorted[sorted.length - 1]
  )?.id;
}
