import { describe, expect, it } from "vitest";
import { atRiskCsvRows, atRiskRows } from "../at-risk-model";
import type { AtRiskStudent } from "@/lib/data/core/at-risk";

const s = (over: Partial<AtRiskStudent>): AtRiskStudent => ({
  email: "a@students.esuhsd.org", name: "Ada Lee", hours: 4, target: 12, projectedHours: 7.5, lastShiftOn: "2026-11-20", period: "S1", ...over,
});

describe("at-risk panel model (#211)", () => {
  it("rows keep the data layer's worst-first order and link to the student detail page", () => {
    const rows = atRiskRows([s({ email: "b+x@students.esuhsd.org", name: "Bo" }), s({ name: "Ada Lee" })]);
    expect(rows.map((r) => r.name)).toEqual(["Bo", "Ada Lee"]);
    expect(rows[0].href).toBe("/admin/students/b%2Bx%40students.esuhsd.org");
  });
  it("shows a dash when a student has never worked a shift", () => {
    expect(atRiskRows([s({ lastShiftOn: null })])[0].lastShift).toBe("None");
    expect(atRiskRows([s({})])[0].lastShift).toBe("Nov 20");
  });
  it("csv rows carry name, email, period, hours, target, projected, last shift", () => {
    expect(atRiskCsvRows([s({})])).toEqual([
      { Name: "Ada Lee", Email: "a@students.esuhsd.org", Period: "S1", Hours: 4, Target: 12, Projected: 7.5, "Last shift": "2026-11-20" },
    ]);
    expect(atRiskCsvRows([s({ lastShiftOn: null })])[0]["Last shift"]).toBe("");
  });
});
