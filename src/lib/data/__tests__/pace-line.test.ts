import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  countedSchoolDays, currentPeriod, gradingPeriodsOf, hoursInPeriod, paceLine, paceLineFor, validateGradingPeriods,
} from "../core/pace-line";
import { validateSetting } from "../core/school-calendar";
import { SEED_GRADING_PERIODS, SEED_SETTINGS } from "../core/school-calendar-seed";

const weekdays = (from: string, to: string) => {
  const out: string[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 !== 0) out.push(d.toISOString().slice(0, 10));
  }
  return out;
};
// Aug 3 .. Jun 4: every weekday, no break.
const year = weekdays("2026-08-03", "2027-06-04");

describe("paceLine (#203)", () => {
  it("before the first shift says to sign up", () => {
    const r = paceLine(0, 12, "2026-12-18", "2026-09-01", year, "S1");
    expect(r.text).toBe("Sign up for a shift to start");
    expect(r.status).toBe("behind");
  });

  it("ahead of target: on track, finishes before the deadline", () => {
    // 1 hr per school day so far (Aug 3..Aug 14 = 10 days, 10 hrs), target 12.
    const r = paceLine(10, 12, "2026-12-18", "2026-08-14", year, "S1");
    expect(r.status).toBe("on-track");
    expect(r.finishOn).toBe("2026-08-18");
    expect(r.text).toBe("S1 closes Dec 18, 2 hrs to go; at your pace you finish Aug 18");
  });

  it("behind: names the shortfall and the month it finishes", () => {
    // 5 hrs in 20 school days (Aug 3..Aug 28) = 0.25/day; 7 more hrs = 28 more days.
    const r = paceLine(5, 12, "2026-09-11", "2026-08-28", year, "S1");
    expect(r.status).toBe("behind");
    expect(r.shortBy).toBe(7);
    expect(r.finishOn).toBe("2026-10-07");
    expect(r.text).toBe("S1 closes Sep 11, 7 hrs short; at your pace you finish in October");
  });

  it("matches the issue example shape", () => {
    const r = paceLine(8.5, 12, "2026-12-18", "2026-12-04", year, "S1");
    expect(r.text).toMatch(/^S1 closes Dec 18, 3\.5 hrs short; at your pace you finish in \w+$/);
  });

  it("target met reads as on track", () => {
    const r = paceLine(12, 12, "2026-12-18", "2026-10-01", year, "S1");
    expect(r).toMatchObject({ status: "on-track", shortBy: 0, text: "S1 target met" });
  });

  it("after the deadline: closed, short or met, no projection", () => {
    expect(paceLine(8.5, 12, "2026-12-18", "2027-01-05", year, "S1")).toMatchObject({
      status: "behind", shortBy: 3.5, finishOn: null, text: "S1 closed Dec 18, 3.5 hrs short",
    });
    expect(paceLine(0, 12, "2026-12-18", "2027-01-05", year, "S1").text).toBe("S1 closed Dec 18, 12 hrs short");
    expect(paceLine(12, 12, "2026-12-18", "2027-01-05", year, "S1")).toMatchObject({ status: "on-track", text: "S1 target met" });
  });

  it("a break does not drag the pace or the projection", () => {
    const noBreak = weekdays("2026-12-14", "2027-01-29");
    const winterBreak = new Set(weekdays("2026-12-21", "2027-01-01"));
    const withBreak = countedSchoolDays(
      noBreak.map((day) => ({ day, dayType: winterBreak.has(day) ? "no_school" : "regular" })) as never,
    );
    expect(withBreak).toHaveLength(noBreak.length - winterBreak.size);
    // Dec 14..Jan 4 spans the break: 6 school days (Dec 14-18, Jan 4), 6 hrs = 1/day, not 6/22.
    const r = paceLine(6, 12, "2027-01-29", "2027-01-04", withBreak, "S1");
    expect(r.paceHrsPerDay).toBe(1);
    // 6 more hrs = 6 more school days after Jan 4: Jan 5..12.
    expect(r.finishOn).toBe("2027-01-12");
    expect(r.status).toBe("on-track");
    // With the break counted as school days the same hours are a slower pace.
    expect(paceLine(6, 12, "2027-01-29", "2027-01-04", noBreak, "S1").paceHrsPerDay).toBeLessThan(1);
  });

  it("cannot finish inside the school year", () => {
    const r = paceLine(0.1, 12, "2027-06-04", "2027-06-01", ["2027-06-01", "2027-06-02", "2027-06-03"], "S2");
    expect(r.finishOn).toBeNull();
    expect(r.text).toBe("S2 closes Jun 4, 11.9 hrs short; at your pace you won't finish this year");
  });

  it("reads without a name", () => {
    expect(paceLine(0, 5, "2026-12-18", "2026-09-01", year).text).toBe("Sign up for a shift to start");
    expect(paceLine(1, 5, "2026-12-18", "2026-12-17", year).text).toMatch(/^Closes Dec 18, 4 hrs short; /);
  });
});

describe("grading periods", () => {
  const periods = [
    { name: "S1", closes_on: "2026-12-18", target_hours: 12 },
    { name: "S2", closes_on: "2027-06-03", target_hours: 13 },
  ];

  it("validates a good list and an empty one", () => {
    expect(() => validateGradingPeriods(periods)).not.toThrow();
    expect(() => validateGradingPeriods([])).not.toThrow();
  });
  it("rejects bad input with a clear message", () => {
    const bad = (v: unknown, re: RegExp) => expect(() => validateGradingPeriods(v)).toThrow(re);
    bad("S1", /list/i);
    bad([null], /Period 1/);
    bad([{ name: "", closes_on: "2026-12-18", target_hours: 5 }], /name/i);
    bad([{ name: "S1", closes_on: "2026-02-30", target_hours: 5 }], /date/i);
    bad([{ name: "S1", closes_on: "12/18/2026", target_hours: 5 }], /date/i);
    bad([{ name: "S1", closes_on: "2026-12-18", target_hours: 0 }], /target/i);
    bad([{ name: "S1", closes_on: "2026-12-18", target_hours: "5" }], /target/i);
    bad([periods[1], periods[0]], /later/i);
    bad([periods[0], { ...periods[1], name: "S1" }], /once/i);
    bad(Array.from({ length: 9 }, (_, i) => ({ name: `P${i}`, closes_on: `2026-0${i + 1}-01`, target_hours: 1 })), /at most/i);
  });
  it("is the rule validateSetting applies", () => {
    expect(() => validateSetting("grading_periods", periods)).not.toThrow();
    expect(() => validateSetting("grading_periods", [periods[1], periods[0]])).toThrow();
  });
  it("gradingPeriodsOf hides invalid or missing", () => {
    expect(gradingPeriodsOf({ grading_periods: periods })).toEqual(periods);
    expect(gradingPeriodsOf({})).toEqual([]);
    expect(gradingPeriodsOf({ grading_periods: "x" })).toEqual([]);
  });
  it("the mock seed has two periods", () => {
    expect(gradingPeriodsOf(SEED_SETTINGS)).toHaveLength(2);
  });

  it("picks the open period, else the last one", () => {
    expect(currentPeriod(periods, "2026-09-01")).toEqual({ period: periods[0], start: null });
    expect(currentPeriod(periods, "2026-12-18")?.period.name).toBe("S1");
    expect(currentPeriod(periods, "2026-12-19")).toEqual({ period: periods[1], start: "2026-12-19" });
    expect(currentPeriod(periods, "2027-07-01")?.period.name).toBe("S2");
    expect(currentPeriod([], "2026-09-01")).toBeNull();
  });

  it("sums ledger hours by attended school date inside the period", () => {
    const e = (createdAt: string, hours: number) => ({ createdAt, hours });
    const entries = [
      e("2026-12-18T23:30:00-08:00", 2), // Dec 18 school time, last day
      e("2026-12-19T05:00:00Z", 1), // Dec 18 21:00 PST, still in
      e("2026-12-19T09:00:00-08:00", 4), // Dec 19, next period
      e("2026-08-10T10:00:00-07:00", 3),
    ];
    expect(hoursInPeriod(entries, null, "2026-12-18")).toBe(6);
    expect(hoursInPeriod(entries, "2026-12-19", "2027-06-03")).toBe(4);
  });

  it("countedSchoolDays drops no_school and weekends", () => {
    const rows = [
      { day: "2026-12-18", dayType: "minimum" }, { day: "2026-12-19", dayType: "regular" },
      { day: "2026-12-21", dayType: "no_school" }, { day: "2026-12-22", dayType: "even" },
    ];
    expect(countedSchoolDays(rows as never)).toEqual(["2026-12-18", "2026-12-22"]);
  });

  it("paceLineFor runs a whole roster from one calendar load", () => {
    const days = year.map((day) => ({ day, dayType: "regular" }));
    const entries = [{ createdAt: "2026-09-02T12:00:00-07:00", hours: 3 }];
    const r = paceLineFor(periods, entries, days as never, "2026-09-10");
    expect(r?.text).toMatch(/^S1 closes Dec 18, 9 hrs short; /);
    expect(paceLineFor([], entries, days as never, "2026-09-10")).toBeNull();
  });
});

describe("migration 0043", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0043_grading_periods_setting.sql"), "utf8");
  it("allows the key, checks its value, and seeds the same periods as the mock", () => {
    expect(sql).toContain("'grade_bands', 'grading_periods'");
    expect(sql).toContain("when 'grading_periods' then public.valid_grading_periods(value)");
    expect(sql).toContain("when 'grade_bands' then public.valid_grade_bands(value)");
    const seeded = sql.match(/\('grading_periods', '(\[.*\])'::jsonb, 'seed'\)/)?.[1];
    expect(JSON.parse(seeded ?? "null")).toEqual(SEED_GRADING_PERIODS);
  });
});
