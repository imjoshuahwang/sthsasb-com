// Planner dates and times in school time (America/Los_Angeles), never the
// runtime's zone, so the Vercel server and any browser print the same text.

const SCHOOL_TIME_ZONE = "America/Los_Angeles";

function formatter(options: Intl.DateTimeFormatOptions, locale = "en-US") {
  return new Intl.DateTimeFormat(locale, { timeZone: SCHOOL_TIME_ZONE, ...options });
}

const long = formatter({ weekday: "short", month: "short", day: "numeric", year: "numeric" });
const title = formatter({ weekday: "short", month: "short", day: "numeric" });
const short = formatter({ month: "short", day: "numeric" });
const time = formatter({ hour: "numeric", minute: "2-digit" });
const key = formatter({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA");

/** "Thu, Sep 3, 2026" */
export const shiftDayLong = (iso: string) => long.format(new Date(iso));
/** "Thu, Sep 3" */
export const shiftDayTitle = (iso: string) => title.format(new Date(iso));
/** "Sep 3" */
export const shiftDayShort = (iso: string) => short.format(new Date(iso));
/** "2026-09-03" */
export const shiftDateKey = (iso: string) => key.format(new Date(iso));
/** "3:40 PM–5:30 PM" */
export const shiftTimeRange = (startsAt: string, endsAt: string) =>
  `${time.format(new Date(startsAt))}–${time.format(new Date(endsAt))}`;
