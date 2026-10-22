import { afterEach, describe, expect, it } from "vitest";
import {
  schoolMonthDay,
  schoolMonthDayTime,
  schoolMonthDayYear,
  schoolMonthDayYearTime,
} from "../school-format";

// Staff and student pages render these instants on the server (UTC on Vercel)
// and again in the browser. Every label must read as school time
// (America/Los_Angeles) whatever zone the runtime is in, or React throws
// hydration error #418 (#237) and the text is wrong for the reader (#242).
const ZONES = ["UTC", "America/Los_Angeles", "Asia/Tokyo"];
const originalTz = process.env.TZ;

afterEach(() => {
  if (originalTz === undefined) delete process.env.TZ;
  else process.env.TZ = originalTz;
});

function inEachZone(fn: () => string): string[] {
  return ZONES.map((zone) => {
    process.env.TZ = zone;
    return fn();
  });
}

describe("school-time labels", () => {
  // 2026-09-16T03:05Z is Sep 15, 8:05 PM Pacific (PDT), but Sep 16 in UTC/Tokyo.
  const at = "2026-09-16T03:05:00Z";

  it("renders the Pacific day and time in every runtime zone", () => {
    expect(inEachZone(() => schoolMonthDay(at))).toEqual(Array(3).fill("Sep 15"));
    expect(inEachZone(() => schoolMonthDayYear(at))).toEqual(Array(3).fill("Sep 15, 2026"));
    expect(inEachZone(() => schoolMonthDayTime(at))).toEqual(Array(3).fill("Sep 15, 8:05 PM"));
    expect(inEachZone(() => schoolMonthDayYearTime(at))).toEqual(Array(3).fill("Sep 15, 2026 8:05 PM"));
  });

  it("handles standard time and the year boundary", () => {
    // 2027-01-01T07:45Z is Dec 31, 2026 11:45 PM PST.
    const nye = "2027-01-01T07:45:00Z";
    expect(inEachZone(() => schoolMonthDayYearTime(nye))).toEqual(Array(3).fill("Dec 31, 2026 11:45 PM"));
  });
});
