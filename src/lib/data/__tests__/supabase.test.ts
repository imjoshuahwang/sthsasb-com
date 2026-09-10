import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  filters: [] as { table: string; column: string; values: unknown }[],
  rpcCalls: [] as { name: string; args: unknown }[],
  respond: (_query: { table: string; operation: string; from?: number; to?: number }) => {
    void _query;
    return { data: null as unknown, error: null as { message: string } | null };
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    rpc(name: string, args: unknown) {
      mockState.rpcCalls.push({ name, args });
      return Promise.resolve(mockState.respond({ table: name, operation: "rpc" }));
    },
    from(table: string) {
      let operation = "select";
      const result = () => mockState.respond({ table, operation });
      const query: Record<string, unknown> & PromiseLike<unknown> = {
        select: () => query,
        insert: () => { operation = "insert"; return query; },
        update: () => { operation = "update"; return query; },
        upsert: () => { operation = "upsert"; return query; },
        delete: () => { operation = "delete"; return query; },
        eq: () => query,
        in: (column: string, values: unknown) => {
          mockState.filters.push({ table, column, values });
          return query;
        },
        is: () => query,
        gt: () => query,
        gte: () => query,
        lte: () => query,
        or: () => query,
        order: () => query,
        limit: () => query,
        range: (from: number, to: number) => Promise.resolve(mockState.respond({ table, operation, from, to })),
        maybeSingle: () => Promise.resolve(result()),
        single: () => Promise.resolve(result()),
        then: (resolve, reject) => Promise.resolve(result()).then(resolve, reject),
      };
      return query;
    },
  }),
}));

import { supabaseDb } from "../supabase";

describe("Supabase data reads", () => {
  beforeEach(() => {
    mockState.filters = [];
    mockState.rpcCalls = [];
    process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key";
  });

  it("paginates full-roster hours past PostgREST's 1,000-row cap", async () => {
    const ranges: [number, number][] = [];
    const rows = Array.from({ length: 1001 }, (_, index) => ({
      id: `hours-${index}`,
      student_email: "student@students.sths.org",
      student_name: "Student",
      signup_id: null,
      opportunity_id: null,
      opportunity_title: null,
      hours: 1,
      source: "admin_manual",
      note: null,
      created_by: "admin@sths.org",
      created_at: "2026-01-01T00:00:00.000Z",
      historical: true,
    }));
    mockState.respond = ({ table, from, to }) => {
      expect(table).toBe("hours_entries");
      ranges.push([from ?? -1, to ?? -1]);
      return { data: rows.slice(from, (to ?? -1) + 1), error: null };
    };

    const result = await supabaseDb.getHoursForEmails(["student@students.sths.org"]);

    expect(result.get("student@students.sths.org")?.entries).toHaveLength(1001);
    expect(result.get("student@students.sths.org")?.total).toBe(1001);
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
  });

  it("surfaces a later-page error instead of returning a silently truncated hours total", async () => {
    const ranges: [number, number][] = [];
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `hours-${index}`,
      student_email: "student@students.sths.org",
      student_name: "Student",
      signup_id: null,
      opportunity_id: null,
      opportunity_title: null,
      hours: 1,
      source: "admin_manual",
      note: null,
      created_by: "admin@sths.org",
      created_at: "2026-01-01T00:00:00.000Z",
      historical: true,
    }));
    mockState.respond = ({ table, from, to }) => {
      expect(table).toBe("hours_entries");
      ranges.push([from ?? -1, to ?? -1]);
      return from === 0
        ? { data: firstPage, error: null }
        : { data: null, error: { message: "page two unavailable" } };
    };

    await expect(
      supabaseDb.getHoursForEmails(["student@students.sths.org"]),
    ).rejects.toThrow("hours_entries list failed: page two unavailable");
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
  });

  it("reads a single public opportunity without loading planner series or event metadata", async () => {
    const calls: string[] = [];
    const opportunity = {
      id: "one", title: "One", description: "One shift", location: "Room 1", category: "Events",
      starts_at: "2026-09-15T22:00:00.000Z", ends_at: "2026-09-16T00:00:00.000Z", capacity: 8,
      hours_value: 2, bonus_hours: 0, color: "#123456", image_url: null, status: "open",
      publish_at: null, created_by: "advisor@example.com", created_at: "2026-09-01T00:00:00.000Z",
      event_id: "event-one", series_id: null,
    };
    mockState.respond = ({ table }) => {
      calls.push(table);
      if (table === "opportunities") return { data: calls.filter((call) => call === "opportunities").length === 1 ? opportunity : [opportunity], error: null };
      if (table === "signups") return { data: [], error: null };
      return { data: null, error: null };
    };

    const detail = await supabaseDb.getPublicOpportunityDetail("one");

    expect(detail?.opportunity.id).toBe("one");
    expect(detail?.siblings).toHaveLength(1);
    expect(detail?.event).toBeNull();
    expect(calls).toEqual(["opportunities", "opportunities", "signups"]);
    expect(calls).not.toContain("opportunity_series");
  });

  it("returns only public sibling dates for a multi-date opportunity", async () => {
    const calls: string[] = [];
    const base = {
      title: "Event", description: "A shift", location: "Room 1", category: "Events",
      ends_at: "2026-09-16T00:00:00.000Z", capacity: 8, hours_value: 2, bonus_hours: 0,
      color: "#123456", image_url: null, status: "open", publish_at: null,
      created_by: "advisor@example.com", created_at: "2026-09-01T00:00:00.000Z", event_id: "event-one", series_id: null,
    };
    const first = { ...base, id: "one", starts_at: "2026-09-15T22:00:00.000Z" };
    const second = { ...base, id: "two", starts_at: "2026-09-17T22:00:00.000Z" };
    const hidden = { ...base, id: "draft", starts_at: "2026-09-16T22:00:00.000Z", status: "draft" };
    mockState.respond = ({ table }) => {
      calls.push(table);
      // The second opportunities response models PostgREST after the method's
      // status filter has excluded this draft sibling.
      if (table === "opportunities") return {
        data: calls.filter((call) => call === "opportunities").length === 1
          ? first
          : [first, hidden, second].filter((shift) => shift.status === "open" || shift.status === "closed"),
        error: null,
      };
      if (table === "signups") return { data: [{ opportunity_id: "two" }], error: null };
      if (table === "opportunity_events") return { data: { id: "event-one", name: "Event", welcome_message: "Welcome", category: "Events", default_location: "Room 1", color: "#123456", created_by: "advisor@example.com", created_at: "2026-09-01T00:00:00.000Z" }, error: null };
      return { data: null, error: null };
    };

    const detail = await supabaseDb.getPublicOpportunityDetail("one");

    expect(detail?.siblings.map((shift) => shift.id)).toEqual(["one", "two"]);
    expect(detail?.siblings.map((shift) => shift.id)).not.toContain(hidden.id);
    expect(mockState.filters).toContainEqual({
      table: "opportunities", column: "status", values: ["open", "closed"],
    });
    expect(detail?.siblings[1].spotsLeft).toBe(7);
    expect(detail?.event?.name).toBe("Event");
    expect(calls).not.toContain("opportunity_series");
  });

  it("routes an attendance undo through its one-entry atomic RPC", async () => {
    const operations: string[] = [];
    mockState.respond = ({ table, operation }) => {
      operations.push(`${table}:${operation}`);
      if (table === "triage_history" && operation === "select") return { data: {
        id: "history-1", session_id: "session-1", card_id: "att:signup-1", kind: "attendance",
        decision: "yes", summary: "Student marked present", actor: "admin@sths.org",
        at: "2026-09-03T12:00:00.000Z", reverted_at: null, reverted_by: null,
        revert_data: { kind: "attendance", signupId: "signup-1" },
      }, error: null };
      if (table === "undo_triage_credit_decision") return { data: { ok: false, message: "late failure rolled back" }, error: null };
      return { data: null, error: null };
    };
    await expect(supabaseDb.undoTriageDecision({ historyId: "history-1", actor: "admin@sths.org" }))
      .resolves.toEqual({ ok: false, message: "late failure rolled back" });
    expect(operations).toEqual(["triage_history:select", "undo_triage_credit_decision:rpc"]);
  });

  it("propagates an atomic undo-from RPC failure without fallback writes for attendance and hours requests", async () => {
    for (const [kind, cardId] of [["attendance", "att:signup-1"], ["hours_request", "hours:req-1"]] as const) {
      const operations: string[] = [];
      mockState.respond = ({ table, operation }) => {
        operations.push(`${table}:${operation}`);
        if (table === "triage_history" && operation === "select") return operations.filter((entry) => entry === "triage_history:select").length === 1
          ? { data: { at: "2026-03-08T16:00:00.000Z" }, error: null }
          : { data: [{ id: `${kind}-history`, session_id: "session-1", card_id: cardId, kind, decision: "yes", summary: `${kind} decision`, actor: "admin@sths.org", at: "2026-03-08T16:00:00.000Z", reverted_at: null, reverted_by: null, revert_data: { kind } }], error: null };
        if (table === "undo_triage_credit_decision") return { data: null, error: { message: "late atomic fault" } };
        return { data: null, error: null };
      };
      await expect(supabaseDb.undoTriageFrom({ historyId: "anchor", actor: "admin@sths.org" })).rejects.toThrow("undo triage credit decision failed: late atomic fault");
      expect(mockState.rpcCalls).toEqual([{ name: "undo_triage_credit_decision", args: { p_history_id: `${kind}-history`, p_actor: "admin@sths.org" } }]);
      expect(operations).toEqual(["triage_history:select", "triage_history:select", "undo_triage_credit_decision:rpc"]);
      mockState.rpcCalls = [];
    }
  });

  it("reconciles only cutoff-forward dates for future edits without a replacement schedule", async () => {
    const event = { id: "event-1", name: "Boundary event", welcome_message: "Welcome", category: "Events", default_location: "Room 1", color: "#123456", created_by: "admin@sths.org", created_at: "2026-01-01T00:00:00.000Z" };
    const series = { id: "series-1", event_id: event.id, title: "Boundary shift", description: "Description", location: "Room 1", start_time: "09:00", duration_minutes: 60, capacity: 8, hours_value: 2, bonus_hours: 0, schedule: { kind: "dates", dates: ["2026-03-07", "2026-03-08", "2026-03-09"] }, created_by: "admin@sths.org", created_at: "2026-01-01T00:00:00.000Z" };
    const shifts = [["past", "2026-03-07T17:00:00.000Z"], ["pivot", "2026-03-08T16:00:00.000Z"], ["future", "2026-03-09T16:00:00.000Z"]].map(([id, starts_at]) => ({ id, title: series.title, description: series.description, location: series.location, category: "Events", starts_at, ends_at: new Date(new Date(starts_at).getTime() + 3_600_000).toISOString(), capacity: 8, hours_value: 2, bonus_hours: 0, color: "#123456", image_url: null, status: "open" as const, publish_at: null, created_by: "admin@sths.org", created_at: "2026-01-01T00:00:00.000Z", event_id: event.id, series_id: series.id }));
    const responses: Record<string, unknown[]> = { opportunity_series: [series, [series], series, [series]], opportunities: [shifts[1], shifts, shifts, shifts[1], shifts, shifts], opportunity_events: [[event], [event]], signups: [[], []] };
    mockState.respond = ({ table }) => ({ data: responses[table]?.shift() ?? null, error: null });
    const futurePlan = await supabaseDb.updateSeries({ seriesId: series.id, opportunityId: "pivot", scope: "future", template: {}, actor: "admin@sths.org" });
    const wholePlan = await supabaseDb.updateSeries({ seriesId: series.id, opportunityId: "pivot", scope: "series", template: {}, actor: "admin@sths.org" });
    expect(futurePlan.shifts.map((shift) => shift.id)).toEqual(["past", "pivot", "future"]);
    expect(wholePlan.shifts.map((shift) => shift.id)).toEqual(["past", "pivot", "future"]);
    const [future, whole] = mockState.rpcCalls;
    expect(future).toMatchObject({ name: "apply_series_schedule_reconciliation", args: { p_series_id: series.id, p_pivot_id: "pivot", p_scope: "future", p_event_id: event.id, p_series: { schedule: { kind: "dates", dates: ["2026-03-08", "2026-03-09"] }, old_schedule: { kind: "dates", dates: ["2026-03-07"] }, delete_old: false } } });
    expect((future.args as { p_retained: { id: string }[] }).p_retained.map((row) => row.id)).toEqual(["pivot", "future"]);
    expect(whole).toMatchObject({ name: "apply_series_schedule_reconciliation", args: { p_scope: "series", p_series: { schedule: series.schedule, old_schedule: { kind: "dates", dates: [] }, delete_old: false } } });
    expect((whole.args as { p_retained: { id: string }[] }).p_retained.map((row) => row.id)).toEqual(["past", "pivot", "future"]);
  });

});
