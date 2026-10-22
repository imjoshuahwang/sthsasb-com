// Date labels for instants, always in school time. date-fns `format` follows the
// runtime zone, so a UTC server and a Pacific browser print different text for
// the same instant: hydration error #418 (#237). Native Intl with the zone
// pinned prints the same thing everywhere, and keeps date-fns out of client
// bundles.

import { SCHOOL_TIME_ZONE } from "@/lib/types/schedule";

const dayFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  month: "short",
  day: "numeric",
});
const dayYearFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  month: "short",
  day: "numeric",
  year: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  hour: "numeric",
  minute: "2-digit",
});

/** "Sep 15" */
export function schoolMonthDay(at: string): string {
  return dayFormatter.format(new Date(at));
}

/** "Sep 15, 2026" */
export function schoolMonthDayYear(at: string): string {
  return dayYearFormatter.format(new Date(at));
}

/** "Sep 15, 8:05 PM" */
export function schoolMonthDayTime(at: string): string {
  const date = new Date(at);
  return `${dayFormatter.format(date)}, ${timeFormatter.format(date)}`;
}

/** "Sep 15, 2026 8:05 PM" */
export function schoolMonthDayYearTime(at: string): string {
  const date = new Date(at);
  return `${dayYearFormatter.format(date)} ${timeFormatter.format(date)}`;
}
