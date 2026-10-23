import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Call = { table: string; op: string; filters: { kind: string; column: string; value: unknown }[]; range?: [number, number] };

const state = vi.hoisted(() => ({
  calls: [] as Call[],
  respond: ((call: Call) => { void call; return { data: null as unknown, error: null as { message: string } | null }; }),
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from(table: string) {
      const call: Call = { table, op: "select", filters: [] };
      const run = () => {
        state.calls.push(call);
        return Promise.resolve(state.respond(call));
      };
      const query: Record<string, unknown> & PromiseLike<unknown> = {
        select: () => query,
        insert: () => { call.op = "insert"; return query; },
        update: () => { call.op = "update"; return query; },
        upsert: () => { call.op = "upsert"; return query; },
        delete: () => { call.op = "delete"; return query; },
        order: () => query,
        limit: () => query,
        or: () => query,
        is: () => query,
        range: (from: number, to: number) => { call.range = [from, to]; return run(); },
        maybeSingle: () => run(),
        single: () => run(),
        then: (resolve, reject) => run().then(resolve, reject),
      };
      for (const kind of ["eq", "in", "gt", "gte", "lte"]) {
        query[kind] = (column: string, value: unknown) => { call.filters.push({ kind, column, value }); return query; };
      }
      return query;
    },
    rpc: () => Promise.resolve({ data: null, error: null }),
  }),
}));

import { supabaseDb } from "../supabase";
import { roundHours } from "../../my-hours";

/** Serves `rows` the way PostgREST would: capped at 1,000 per response. */
function paged(rows: unknown[], call: Call) {
  const [from, to] = call.range ?? [0, 999];
  return { data: rows.slice(from, Math.min(to, from + 999) + 1), error: null };
}

const emailOf = (i: number) => `s${i}@students.sths.org`;
const hoursRow = (i: number, email = emailOf(i)) => ({
  id: `h${i}`, student_email: email, student_name: `S${i}`, signup_id: null, opportunity_id: null,
  hours: 1, note: null, source: "admin_manual", created_by: "a@sths.org", created_at: "2026-01-01T00:00:00.000Z",
});

describe("supabase reads past the 1,000-row cap", () => {
  beforeEach(() => {
    state.calls = [];
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  });

  it("carries a bound phone through single-shift and bulk attendance reads", async () => {
    const row = {
      id: "su1", opportunity_id: "opp1", student_email: "s1@example.test", student_name: "Sam",
      state: "active", attended: true, wants_reminder: false, created_at: "2026-01-01T00:00:00.000Z",
      state_changed_by: null, state_reason: null, checkin_device: "phone-1",
    };
    state.respond = (call) => call.table === "opportunities"
      ? { data: call.range ? [{ id: "opp1", capacity: 2 }] : { id: "opp1", capacity: 2 }, error: null }
      : call.table === "signups" ? paged([row], call) : { data: [], error: null };
    expect((await supabaseDb.listSignups("opp1"))[0].checkinDevice).toBe("phone-1");
    expect((await supabaseDb.listSignupsForOpportunities(["opp1"]))[0].checkinDevice).toBe("phone-1");
  });

  it("listStudents returns all 1,001 students and accounts, totals from v_student_totals, never scanning hours or signups", async () => {
    const students = Array.from({ length: 1001 }, (_, i) => ({
      email: emailOf(i), name: `S${i}`, grade_level: null, student_id: null, asb_period: null,
      officer_scope: "none", officer_role: null,
    }));
    const accounts = Array.from({ length: 1001 }, (_, i) => ({ email: emailOf(i), status: i === 1000 ? "deactivated" : "active" }));
    const totals = Array.from({ length: 1001 }, (_, i) => ({ student_email: emailOf(i), student_name: `S${i}`, total_hours: i === 5 ? "2.5" : 1 }));
    state.respond = (call) => {
      if (call.table === "students") return paged(students, call);
      if (call.table === "accounts") return paged(accounts, call);
      if (call.table === "v_student_totals") return paged(totals, call);
      return { data: [], error: null };
    };

    const out = await supabaseDb.listStudents();

    expect(out).toHaveLength(1001);
    expect(out.find((s) => s.email === emailOf(1000))?.accountStatus).toBe("deactivated");
    expect(out.find((s) => s.email === emailOf(5))?.totalHours).toBe(2.5);
    expect(out.find((s) => s.email === emailOf(6))?.totalHours).toBe(1);
    for (const table of ["students", "accounts", "v_student_totals"]) {
      expect(state.calls.some((c) => c.table === table && c.range?.[0] === 1000)).toBe(true);
    }
    // Query count is bounded by roster pages only, independent of hours/signups rows.
    expect(state.calls.some((c) => c.table === "hours_entries" || c.table === "signups")).toBe(false);
    expect(state.calls.length).toBeLessThanOrEqual(8);
  });

  it("getStudentTotal is one bounded v_student_totals read", async () => {
    state.respond = () => ({ data: { total_hours: "4.25" }, error: null });
    expect(await supabaseDb.getStudentTotal(" Me@Students.sths.org ")).toBe(4.25);
    expect(state.calls).toHaveLength(1);
    expect(state.calls[0].table).toBe("v_student_totals");
    expect(state.calls[0].filters).toContainEqual({ kind: "eq", column: "student_email", value: "me@students.sths.org" });
  });

  it("getHoursForEmails chunks a big email list and returns every email", async () => {
    const emails = Array.from({ length: 450 }, (_, i) => emailOf(i));
    state.respond = (call) => {
      const asked = call.filters.find((f) => f.kind === "in")?.value as string[];
      return { data: asked.map((e, i) => hoursRow(i, e)), error: null };
    };

    const out = await supabaseDb.getHoursForEmails(emails);

    const sizes = state.calls.filter((c) => c.table === "hours_entries").map((c) => (c.filters.find((f) => f.kind === "in")?.value as string[]).length);
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(200);
    expect(sizes.reduce((a, b) => a + b, 0)).toBe(450);
    expect(out.size).toBe(450);
    expect(out.get(emailOf(449))?.total).toBe(1);
  });

  it("listSignupsForOpportunities chunks ids and pages past 1,000 signups with a bounded query count", async () => {
    const ids = Array.from({ length: 450 }, (_, i) => `opp${i}`);
    const rows = Array.from({ length: 1200 }, (_, i) => ({
      id: `su${i}`, opportunity_id: "opp0", student_email: emailOf(i), student_name: `S${i}`,
      state: "active", attended: null, wants_reminder: false, created_at: "2026-01-01T00:00:00.000Z",
      state_changed_by: null, state_reason: null,
    }));
    state.respond = (call) => {
      const asked = call.filters.find((f) => f.kind === "in")?.value as string[];
      if (call.table === "opportunities") return { data: asked.map((id) => ({ id, capacity: 2000 })), error: null };
      if (call.table === "signups") return asked.includes("opp0") ? paged(rows, call) : { data: [], error: null };
      return { data: [], error: null };
    };

    const out = await supabaseDb.listSignupsForOpportunities(ids);

    expect(out).toHaveLength(1200);
    const sizes = state.calls.map((c) => (c.filters.find((f) => f.kind === "in")?.value as string[]).length);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(200);
    // 3 id chunks x (1 capacity page + signup pages), plus the one extra page for the 1,200 rows.
    expect(state.calls.length).toBeLessThanOrEqual(8);
  });

  it("triage history query is bounded to today, not the whole table", async () => {
    state.respond = () => ({ data: [], error: null });
    await supabaseDb.listTriageHistory();
    const call = state.calls.find((c) => c.table === "triage_history");
    const gte = call?.filters.find((f) => f.kind === "gte" && f.column === "at");
    expect(gte).toBeDefined();
    const bound = new Date(gte!.value as string).getTime();
    expect(Date.now() - bound).toBeLessThan(48 * 3600 * 1000);
    expect(bound).toBeLessThanOrEqual(Date.now());
  });

  it("a failing optional triage read does not take down the queue", async () => {
    state.respond = (call) => {
      if (call.table === "hours_requests") {
        return { data: [{
          id: "r1", student_email: "a@students.sths.org", student_name: "A", hours: 2, justification: "j",
          voucher_note: null, status: "pending", created_at: "2026-09-01T00:00:00.000Z", resolved_at: null, resolved_by: null,
        }], error: null };
      }
      if (call.table === "students") return { data: null, error: { message: "boom" } };
      return { data: [], error: null };
    };
    const cards = await supabaseDb.listTriageCards();
    expect(cards.map((c) => c.id)).toContain("hoursreq:r1");
  });

  it("snooze clearing surfaces errors", async () => {
    state.respond = (call) => {
      if (call.table === "triage_snoozes" && call.op === "delete") return { data: null, error: { message: "snooze delete denied" } };
      if (call.table === "roster" && call.op === "select") return { data: { email: "a@students.sths.org" }, error: null };
      if (call.table === "students" && call.op === "upsert") return { data: null, error: { message: "students denied" } };
      return { data: null, error: null };
    };
    await expect(supabaseDb.resolveTriageCard({ cardId: "x", decision: "yes", actor: "a@sths.org" }))
      .rejects.toThrow("snooze delete denied");
  });

  it("listHoursRequests filters by studentEmail, case-insensitively", async () => {
    state.respond = () => ({ data: [], error: null });
    await supabaseDb.listHoursRequests({ studentEmail: " Me@Students.sths.org " });
    const call = state.calls.find((c) => c.table === "hours_requests");
    expect(call?.filters).toContainEqual({ kind: "eq", column: "student_email", value: "me@students.sths.org" });
  });

  it("listHoursRequests returns all 1,001 rows", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => ({
      id: `r${i}`, student_email: emailOf(i), student_name: "S", hours: 1, justification: "j",
      voucher_note: null, status: "pending", created_at: "2026-09-01T00:00:00.000Z", resolved_at: null, resolved_by: null,
    }));
    state.respond = (call) => paged(rows, call);
    expect(await supabaseDb.listHoursRequests()).toHaveLength(1001);
  });
});

describe("roundHours", () => {
  it("rounds to cents", () => {
    expect(roundHours(0.5833333333)).toBe(0.58);
    expect(roundHours(16.25)).toBe(16.25);
  });

  it("is defined in exactly one place in src/lib", () => {
    const files = ["derive.ts", "../my-hours.ts"].map((f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
    const defs = files.filter((src) => /(const|function)\s+roundHours\b/.test(src));
    expect(defs).toHaveLength(1);
  });
});
