import { beforeEach, describe, expect, it, vi } from "vitest";

const PERIODS = [{ name: "S1", closes_on: "2026-12-18", target_hours: 12 }];
const state = vi.hoisted(() => ({
  tables: [] as string[],
  rpcs: [] as { fn: string; args: unknown }[],
  rpcRows: [] as unknown[],
}));

function weekdayRows() {
  const out: unknown[] = [];
  for (let t = Date.parse("2026-08-03T00:00:00Z"); t <= Date.parse("2027-03-01T00:00:00Z"); t += 86_400_000) {
    const d = new Date(t).toISOString().slice(0, 10);
    out.push({ day: d, school_year: "2026-27", day_type: "regular", note: null, source: "seed" });
  }
  return out;
}

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from(table: string) {
      state.tables.push(table);
      const data = table === "app_settings" ? [{ key: "grading_periods", value: PERIODS }] : table === "school_days" ? weekdayRows() : [];
      const q: Record<string, unknown> = {};
      for (const k of ["select", "in", "eq", "order", "gt", "gte", "lte", "range", "limit"]) q[k] = () => q;
      q.then = (res: (v: unknown) => unknown) => res({ data, error: null });
      return q;
    },
    rpc(fn: string, args: unknown) {
      state.rpcs.push({ fn, args });
      return Promise.resolve({ data: state.rpcRows, error: null });
    },
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:0";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";

import { supabaseDb } from "../supabase";
import { mockDb } from "../mock";
import { store } from "../mock/store";

const INSIDE = new Date("2026-12-04T20:00:00Z");
const OUTSIDE = new Date("2026-11-20T20:00:00Z");

beforeEach(() => {
  state.tables = [];
  state.rpcs = [];
  state.rpcRows = [];
});

describe("listAtRiskStudents: supabase", () => {
  it("makes one totals call for the whole roster and never pages hours_entries or students", async () => {
    state.rpcRows = [
      { email: "a@s.test", name: "Ada A", period_hours: "0", last_shift_on: null },
      { email: "b@s.test", name: "Bo B", period_hours: "3", last_shift_on: "2026-11-20" },
      { email: "c@s.test", name: "Cy C", period_hours: "12", last_shift_on: "2026-12-01" },
    ];
    const list = await supabaseDb.listAtRiskStudents(INSIDE);
    expect(state.rpcs).toEqual([{ fn: "at_risk_period_hours", args: { p_from: null, p_to: "2026-12-18" } }]);
    expect(state.tables).not.toContain("hours_entries");
    expect(state.tables).not.toContain("students");
    expect(list.map((s) => [s.name, s.projectedHours, s.lastShiftOn])).toEqual([["Ada A", 0, null], ["Bo B", 3.33, "2026-11-20"]]);
  });

  it("outside the lead window returns empty without touching the totals", async () => {
    expect(await supabaseDb.listAtRiskStudents(OUTSIDE)).toEqual([]);
    expect(state.rpcs).toEqual([]);
  });
});

describe("listAtRiskStudents: mock", () => {
  it("lists active roster students short of target; skips inactive and met-target; empty outside the window", async () => {
    const s = store();
    await mockDb.setSetting({ key: "grading_periods", value: PERIODS, actor: "t@esuhsd.org" });
    const add = (email: string, first: string, active: boolean, hours: number) => {
      s.roster.set(email, {
        email, studentId: "1", firstName: first, lastName: "Risk", preferredName: null, gradeLevel: 10, active, source: "manual", importBatch: null,
      });
      if (hours) {
        s.hours.push({
          id: `h-${email}`, studentEmail: email, studentName: first, hours, note: "", source: "admin_manual", createdBy: "t", createdAt: "2026-11-20T20:00:00.000Z",
        });
      }
    };
    add("zz-none@s.test", "Zero", true, 0);
    add("zz-low@s.test", "Low", true, 3);
    add("zz-met@s.test", "Met", true, 12);
    add("zz-gone@s.test", "Gone", false, 0);
    const mine = (await mockDb.listAtRiskStudents(INSIDE)).filter((r) => r.email.startsWith("zz-"));
    expect(mine.map((r) => [r.name, r.hours, r.target, r.lastShiftOn])).toEqual([
      ["Zero Risk", 0, 12, null], ["Low Risk", 3, 12, "2026-11-20"],
    ]);
    expect(await mockDb.listAtRiskStudents(OUTSIDE)).toEqual([]);
  });
});
