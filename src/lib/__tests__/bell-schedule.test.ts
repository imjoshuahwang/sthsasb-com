import { describe, expect, it } from "vitest";
import { BELL_SCHEDULE, dayTypeOf, patternDayType, presetFor, startTimeWarning, timeLabel } from "../bell-schedule";

describe("bell schedule lookup", () => {
  it("maps weekdays to Mon regular, Tue/Thu odd, Wed/Fri even, weekends none", () => {
    // 2026-09-14 is a Monday.
    expect(["14", "15", "16", "17", "18", "19", "20"].map((d) => patternDayType(`2026-09-${d}`)))
      .toEqual(["regular", "odd", "even", "odd", "even", null, null]);
  });

  it("lets calendar rows override the weekday pattern", () => {
    expect(dayTypeOf("2026-09-15", { "2026-09-15": "minimum" })).toBe("minimum");
    expect(dayTypeOf("2026-09-15", {})).toBe("odd");
  });

  it("formats times in 12-hour school time", () => {
    expect(timeLabel("00:05")).toBe("12:05 AM");
    expect(timeLabel("13:00")).toBe("1:00 PM");
  });

  it("fills lunch and tutorial from the day's bell, and has no tutorial on a minimum day", () => {
    expect(presetFor("lunch", "odd")).toEqual({ startTime: BELL_SCHEDULE.odd.lunch.start, durationMinutes: 40 });
    expect(presetFor("tutorial", "even")?.durationMinutes).toBe(30);
    expect(presetFor("tutorial", "minimum")).toBeNull();
    expect(presetFor("lunch", null)).toEqual(presetFor("lunch", "regular"));
  });

  it("warns for a start outside the day's school hours, never inside", () => {
    expect(startTimeWarning("2026-09-15", "12:15")).toBeNull();
    expect(startTimeWarning("2026-09-15", "07:00")).toMatch(/before the 8:30 AM first bell \(odd day\)/);
    expect(startTimeWarning("2026-09-16", "15:30")).toMatch(/after the 3:30 PM dismissal \(even day\)/);
  });

  it("uses minimum-day hours and flags no-school days from the calendar", () => {
    const cal = { "2026-12-16": "minimum", "2026-11-11": "no_school" } as const;
    expect(startTimeWarning("2026-12-16", "14:00", cal)).toMatch(/1:00 PM dismissal \(minimum day\)/);
    expect(startTimeWarning("2026-12-16", "12:00", cal)).toBeNull();
    expect(startTimeWarning("2026-11-11", "10:00", cal)).toBe("no school.");
  });

  it("does not warn on weekends", () => {
    expect(startTimeWarning("2026-09-19", "06:00")).toBeNull();
  });
});
