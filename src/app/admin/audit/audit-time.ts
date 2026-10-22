import { formatDistanceStrict } from "date-fns";
import { SCHOOL_TIME_ZONE } from "@/lib/types/schedule";

// Audit times are school time (America/Los_Angeles). The page formats them on
// the server and hands the client plain strings: a formatter that follows the
// runtime zone renders differently on a UTC server and a browser elsewhere,
// which is hydration error #418 (#138).
const exactFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: SCHOOL_TIME_ZONE,
  year: "numeric",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  second: "2-digit",
  timeZoneName: "short",
});

export function auditTimeLabel(at: string, now = new Date()): { relative: string; exact: string } {
  const date = new Date(at);
  return {
    relative: formatDistanceStrict(date, now, { addSuffix: true }),
    exact: exactFormatter.format(date),
  };
}
