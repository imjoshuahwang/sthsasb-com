import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atRiskLeadDaysOf, atRiskWindow, rankAtRisk, type AtRiskRow } from "../core/at-risk";
import { validateSetting } from "../core/school-calendar";

const weekdays = (from: string, to: string) => {
  const out: { day: string; dayType: string }[] = [];
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t);
    if (d.getUTCDay() % 6 !== 0) out.push({ day: d.toISOString().slice(0, 10), dayType: "regular" });
  }
  return out;
};
const calendar = weekdays("2026-08-03", "2027-02-26");
const settings = { grading_periods: [{ name: "S1", closes_on: "2026-12-18", target_hours: 12 }, { name: "S2", closes_on: "2027-06-03", target_hours: 13 }] };

// Today Fri 2026-12-04: 90 counted school days so far (Aug 3 on), 10 left before
// the Dec 18 close, so projected = hours * 100/90 and a student is short below 10.8 hrs.
const row = (n: string, periodHours: number, lastShiftOn: string | null = "2026-11-20"): AtRiskRow =>
  ({ email: `${n}@students.esuhsd.org`, name: n.toUpperCase(), periodHours, lastShiftOn });
const fixture = [
  row("a", 0, null), row("b", 3), row("c", 6), row("d", 9), row("e", 10), row("f", 10.8),
  row("g", 12), row("h", 20), row("i", 7.5), row("j", 4.5),
];

describe("at-risk list (#211)", () => {
  it("hand-computed 10-student fixture: exact list, worst first", () => {
    const window = atRiskWindow(settings, "2026-12-04")!;
    const list = rankAtRisk(window, fixture, calendar, "2026-12-04");
    expect(list.map((s) => [s.name, s.hours, s.projectedHours])).toEqual([
      ["A", 0, 0], ["B", 3, 3.33], ["J", 4.5, 5], ["C", 6, 6.67], ["I", 7.5, 8.33], ["D", 9, 10], ["E", 10, 11.11],
    ]);
    expect(list).toHaveLength(7);
    expect(list[0]).toMatchObject({ target: 12, lastShiftOn: null, period: "S1", email: "a@students.esuhsd.org" });
    expect(list[1].lastShiftOn).toBe("2026-11-20");
    // Exactly on pace for 12 (f) and already-met students (g, h) are never listed.
    expect(list.map((s) => s.name)).not.toContain("F");
    expect(list.map((s) => s.name)).not.toContain("G");
  });

  it("opens 14 days before the close by default and not a day earlier", () => {
    expect(atRiskWindow(settings, "2026-12-03")).toBeNull();
    expect(atRiskWindow(settings, "2026-12-04")?.period.name).toBe("S1");
    expect(atRiskWindow(settings, "2026-12-18")?.period.name).toBe("S1");
    expect(atRiskWindow(settings, "2026-12-19")).toBeNull();
  });

  it("at_risk_lead_days moves the window; bad values fall back to 14", () => {
    expect(atRiskWindow({ ...settings, at_risk_lead_days: 7 }, "2026-12-10")).toBeNull();
    expect(atRiskWindow({ ...settings, at_risk_lead_days: 7 }, "2026-12-11")?.period.name).toBe("S1");
    expect([atRiskLeadDaysOf({}), atRiskLeadDaysOf({ at_risk_lead_days: 0 }), atRiskLeadDaysOf({ at_risk_lead_days: 2.5 }), atRiskLeadDaysOf({ at_risk_lead_days: 30 })]).toEqual([14, 14, 14, 30]);
    expect(() => validateSetting("at_risk_lead_days", 30)).not.toThrow();
    expect(() => validateSetting("at_risk_lead_days", 0)).toThrow();
    expect(() => validateSetting("at_risk_lead_days", 61)).toThrow();
  });

  it("no periods set means no window", () => {
    expect(atRiskWindow({}, "2026-12-04")).toBeNull();
  });
});

describe("migration 0047", () => {
  const sql = readFileSync("supabase/migrations/0048_at_risk_lead_days.sql", "utf8");
  it("adds the setting key and a service_role-only RPC over active roster rows", () => {
    expect(sql).toContain("'at_risk_lead_days'");
    expect(sql).toContain("function public.at_risk_period_hours(p_from date, p_to date)");
    expect(sql).toContain("r.active");
    expect(sql).toContain("h.voided_at is null and h.created_at <= now()");
    expect(sql).toContain("revoke all on function public.at_risk_period_hours(date, date) from public, anon, authenticated;");
    expect(sql).toContain("grant execute on function public.at_risk_period_hours(date, date) to service_role;");
  });
});
