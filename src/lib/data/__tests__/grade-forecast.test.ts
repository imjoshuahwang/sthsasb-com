import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { forecastGrade, gradeBandsOf, gradeForecastLine, validateGradeBands } from "../core/grade-forecast";
import { validateSetting } from "../core/school-calendar";
import { SEED_GRADE_BANDS, SEED_SETTINGS } from "../core/school-calendar-seed";

const bands = [
  { min_hours: 5, letter: "D" },
  { min_hours: 10, letter: "C" },
  { min_hours: 15, letter: "B" },
  { min_hours: 20, letter: "A" },
];

describe("forecastGrade (#202)", () => {
  it("lands exactly on a threshold in the higher band", () => {
    expect(forecastGrade(15, bands)).toEqual({ current: "B", next: "A", hoursToNext: 5 });
  });
  it("reports hours to the next band between thresholds", () => {
    expect(forecastGrade(16, bands)).toEqual({ current: "B", next: "A", hoursToNext: 4 });
    expect(forecastGrade(16.25, bands)?.hoursToNext).toBe(3.75);
  });
  it("has no current grade at 0 hrs below the first band", () => {
    expect(forecastGrade(0, bands)).toEqual({ current: null, next: "D", hoursToNext: 5 });
  });
  it("starts at the first band when it begins at 0", () => {
    expect(forecastGrade(0, [{ min_hours: 0, letter: "F" }, { min_hours: 4, letter: "A" }])).toEqual({ current: "F", next: "A", hoursToNext: 4 });
  });
  it("has no next at or past the top band", () => {
    expect(forecastGrade(20, bands)).toEqual({ current: "A", next: null, hoursToNext: null });
    expect(forecastGrade(99, bands)).toEqual({ current: "A", next: null, hoursToNext: null });
  });
  it("returns null with no bands", () => {
    expect(forecastGrade(12, [])).toBeNull();
  });
});

describe("gradeForecastLine", () => {
  it("says what the grade is and what is next", () => {
    expect(gradeForecastLine(16, bands)).toBe("B now, 4 hrs to an A");
    expect(gradeForecastLine(11, bands)).toBe("C now, 4 hrs to a B");
    expect(gradeForecastLine(14, bands)).toBe("C now, 1 hr to a B");
    expect(gradeForecastLine(0, bands)).toBe("5 hrs to a D");
    expect(gradeForecastLine(20, bands)).toBe("A, you're set");
  });
  it("is null when no bands are configured", () => {
    expect(gradeForecastLine(10, [])).toBeNull();
  });
});

describe("validateGradeBands", () => {
  it("accepts ascending bands and an empty list", () => {
    expect(() => validateGradeBands(bands)).not.toThrow();
    expect(() => validateGradeBands([])).not.toThrow();
  });
  it("rejects bands that do not ascend, with a clear message", () => {
    expect(() => validateGradeBands([{ min_hours: 10, letter: "C" }, { min_hours: 5, letter: "D" }])).toThrow(/ascend/i);
  });
  it("rejects duplicate hours or letters", () => {
    expect(() => validateGradeBands([{ min_hours: 5, letter: "D" }, { min_hours: 5, letter: "C" }])).toThrow(/ascend/i);
    expect(() => validateGradeBands([{ min_hours: 5, letter: "B" }, { min_hours: 9, letter: "B" }])).toThrow(/once/i);
  });
  it("rejects malformed entries", () => {
    for (const bad of [
      "A", null, {}, [null], [{ min_hours: "5", letter: "A" }], [{ min_hours: -1, letter: "A" }],
      [{ min_hours: 501, letter: "A" }], [{ min_hours: 5, letter: "" }], [{ min_hours: 5, letter: "ABCDE" }],
      [{ min_hours: 5 }], Array.from({ length: 13 }, (_, i) => ({ min_hours: i, letter: String(i) })),
    ]) expect(() => validateGradeBands(bad)).toThrow();
  });
  it("is the rule validateSetting applies to grade_bands", () => {
    expect(() => validateSetting("grade_bands", bands)).not.toThrow();
    expect(() => validateSetting("grade_bands", [{ min_hours: 9, letter: "A" }, { min_hours: 1, letter: "B" }])).toThrow(/ascend/i);
  });
});

describe("gradeBandsOf", () => {
  it("reads valid stored bands and hides invalid or missing ones", () => {
    expect(gradeBandsOf({ grade_bands: bands })).toEqual(bands);
    expect(gradeBandsOf({})).toEqual([]);
    expect(gradeBandsOf({ grade_bands: "x" })).toEqual([]);
    expect(gradeBandsOf({ grade_bands: [{ min_hours: 9, letter: "A" }, { min_hours: 1, letter: "B" }] })).toEqual([]);
  });
  it("the mock seed includes bands", () => {
    expect(gradeBandsOf(SEED_SETTINGS).length).toBeGreaterThan(1);
  });
});

describe("migration 0042", () => {
  const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/0042_grade_bands_setting.sql"), "utf8");
  it("allows the key, checks its value, and seeds the same bands as the mock", () => {
    expect(sql).toContain("'student_email_domain', 'grade_bands'");
    expect(sql).toContain("when 'grade_bands' then public.valid_grade_bands(value)");
    const seeded = sql.match(/\('grade_bands', '(\[.*\])'::jsonb, 'seed'\)/)?.[1];
    expect(JSON.parse(seeded ?? "null")).toEqual(SEED_GRADE_BANDS);
  });
});
