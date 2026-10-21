import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  fromTables: [] as string[],
  rpcs: [] as { fn: string; args: unknown }[],
  rpcData: {} as Record<string, unknown[]>,
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from(table: string) {
      state.fromTables.push(table);
      const q: Record<string, unknown> = {};
      for (const k of ["select", "in", "eq", "order", "gt", "gte", "lte", "range"]) q[k] = () => q;
      q.then = (res: (v: unknown) => unknown) => res({ data: [], error: null });
      return q;
    },
    rpc(fn: string, args: unknown) {
      state.rpcs.push({ fn, args });
      const result = { data: state.rpcData[fn] ?? [], error: null };
      const p = Promise.resolve(result) as Promise<typeof result> & { range: () => Promise<typeof result> };
      p.range = () => Promise.resolve(result);
      return p;
    },
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://localhost:0";
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";

import { supabaseDb } from "../supabase";
import { bulkActiveCounts, client } from "../supabase/helpers";

beforeEach(() => {
  state.fromTables = [];
  state.rpcs = [];
  state.rpcData = {};
});

describe("leaderboard totals come from SQL", () => {
  it("calls leaderboard_students and never pages hours_entries or signups", async () => {
    state.rpcData.leaderboard_students = [
      { email: "a1@students.esuhsd.org", name: "Ada Lovelace", grade_level: 11, total_hours: 12.5 },
      { email: "b1@students.esuhsd.org", name: "Bo Peep", grade_level: null, total_hours: 0 },
    ];
    const board = await supabaseDb.leaderboard();
    expect(state.rpcs.map((r) => r.fn)).toEqual(["leaderboard_students"]);
    expect(state.fromTables).not.toContain("hours_entries");
    expect(state.fromTables).not.toContain("signups");
    expect(board.studentCount).toBe(2);
    expect(board.topEarner?.hours).toBe(12.5);
    expect(board.classStandings[0].totalHours).toBe(12.5);
  });
});

describe("signup counts come from SQL", () => {
  it("bulkActiveCounts reads active_signup_counts, not signups rows", async () => {
    const id = "11111111-1111-1111-1111-111111111111";
    state.rpcData.active_signup_counts = [{ opportunity_id: id, active_count: 3 }];
    const counts = await bulkActiveCounts(client(), [id]);
    expect(counts.get(id)).toBe(3);
    expect(state.rpcs[0]).toEqual({ fn: "active_signup_counts", args: { p_ids: [id] } });
    expect(state.fromTables).not.toContain("signups");
  });
});

describe("migration 0027", () => {
  const sql = readFileSync("supabase/migrations/0027_leaderboard_and_signup_counts.sql", "utf8");
  it("defines both functions, service_role only", () => {
    expect(sql).toContain("function public.leaderboard_students()");
    expect(sql).toContain("function public.active_signup_counts(p_ids uuid[])");
    expect(sql).toContain("grant execute on function public.leaderboard_students() to service_role;");
    expect(sql).toContain("grant execute on function public.active_signup_counts(uuid[]) to service_role;");
    expect(sql).toContain("created_at <= now()");
  });
});
