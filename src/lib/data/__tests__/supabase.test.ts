import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
  filters: [] as { table: string; column: string; values: unknown }[],
  inserts: [] as { table: string; row: unknown }[],
  respond: (_query: { table: string; operation: string; from?: number; to?: number }) => {
    void _query;
    return { data: null as unknown, error: null as { message: string } | null };
  },
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from(table: string) {
      let operation = "select";
      const result = () => mockState.respond({ table, operation });
      const query: Record<string, unknown> & PromiseLike<unknown> = {
        select: () => query,
        insert: (row: unknown) => { operation = "insert"; mockState.inserts.push({ table, row }); return query; },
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
    rpc(fn: string) {
      const run = (from?: number, to?: number) => Promise.resolve(mockState.respond({ table: fn, operation: "rpc", from, to }));
      return { range: (from: number, to: number) => run(from, to), then: (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej) };
    },
  }),
}));

import { supabaseDb } from "../supabase";

describe("Supabase data reads", () => {
  beforeEach(() => {
    mockState.filters = [];
    mockState.inserts = [];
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
      if (table === "active_signup_counts") return { data: [], error: null };
      return { data: null, error: null };
    };

    const detail = await supabaseDb.getPublicOpportunityDetail("one");

    expect(detail?.opportunity.id).toBe("one");
    expect(detail?.siblings).toHaveLength(1);
    expect(detail?.event).toBeNull();
    expect(calls).toEqual(["opportunities", "opportunities", "active_signup_counts"]);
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
      if (table === "active_signup_counts") return { data: [{ opportunity_id: "two", active_count: 1 }], error: null };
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

  it("does not report an attendance undo as successful when the undo RPC fails", async () => {
    const operations: string[] = [];
    mockState.respond = ({ table, operation }) => {
      operations.push(`${table}:${operation}`);
      if (table === "triage_history" && operation === "select") {
        return {
          data: {
            id: "00000000-0000-4000-8000-0000000000a1", session_id: "session-1", card_id: "att:signup-1",
            kind: "attendance", decision: "yes", summary: "Student marked present",
            actor: "admin@sths.org", at: "2026-09-03T12:00:00.000Z",
            reverted_at: null, reverted_by: null,
            revert_data: { kind: "attendance", signupId: "signup-1" },
          },
          error: null,
        };
      }
      if (table === "signups" && operation === "select") {
        return { data: { student_name: "Student", attended: true }, error: null };
      }
      if (table === "undo_triage_credit_decision") {
        return { data: null, error: { message: "permission denied" } };
      }
      return { data: null, error: null };
    };

    await expect(supabaseDb.undoTriageDecision({
      historyId: "00000000-0000-4000-8000-0000000000a1",
      actor: "admin@sths.org",
    })).rejects.toThrow("undo_triage_credit_decision failed: permission denied");
    expect(operations).not.toContain("audit_log:insert");
    expect(operations).not.toContain("triage_history:update");
  });

  describe("school email proof (#102)", () => {
    const row = (role: string, status: string) => ({ email: "a@esuhsd.org", name: "A", password_hash: "h", role, status, session_generation: 1, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" });

    it("matchRoster matches the pre-account roster table, which has no accounts FK", async () => {
      const tables: string[] = [];
      mockState.respond = ({ table }) => { tables.push(table); return { data: table === "roster" ? { student_id: "12345678" } : null, error: null }; };
      expect(await supabaseDb.matchRoster({ email: "Kid@students.esuhsd.org", studentId: " 12345678 " })).toBe(true);
      expect(tables).toEqual(["roster"]);
    });
    it("matchRoster falls back to an existing student's profile ID, and is false otherwise", async () => {
      mockState.respond = ({ table }) => ({ data: table === "students" ? { student_id: "12345678" } : null, error: null });
      expect(await supabaseDb.matchRoster({ email: "kid@students.esuhsd.org", studentId: "12345678" })).toBe(true);
      mockState.respond = () => ({ data: null, error: null });
      expect(await supabaseDb.matchRoster({ email: "kid@students.esuhsd.org", studentId: "12345678" })).toBe(false);
      expect(await supabaseDb.matchRoster({ email: "kid@students.esuhsd.org", studentId: "  " })).toBe(false);
    });
    it("matchRoster surfaces read errors", async () => {
      mockState.respond = () => ({ data: null, error: { message: "boom" } });
      await expect(supabaseDb.matchRoster({ email: "k@students.esuhsd.org", studentId: "1" })).rejects.toThrow("roster select failed: boom");
    });
    it("rosterIdentity reads the roster row and matches the mock's short name and grade (#162)", async () => {
      const seen: string[] = [];
      mockState.respond = ({ table }) => { seen.push(table); return { data: table === "roster" ? { first_name: "Maya", last_name: "Torres", preferred_name: null, grade_level: 10 } : null, error: null }; };
      expect(await supabaseDb.rosterIdentity({ email: "Maya@students.esuhsd.org", studentId: " 12345678 " }))
        .toEqual({ fullName: "Maya Torres", shortName: "Maya T.", gradeLevel: 10 });
      expect(seen).toEqual(["roster"]);
      mockState.respond = () => ({ data: null, error: null });
      expect(await supabaseDb.rosterIdentity({ email: "k@students.esuhsd.org", studentId: "12345678" })).toBeNull();
      expect(await supabaseDb.rosterIdentity({ email: "k@students.esuhsd.org", studentId: " " })).toBeNull();
    });
    it("listPendingStaff maps pending staff rows", async () => {
      mockState.respond = ({ table }) => { expect(table).toBe("accounts"); return { data: [row("staff", "pending")], error: null }; };
      const out = await supabaseDb.listPendingStaff();
      expect(out.map((a) => [a.email, a.status])).toEqual([["a@esuhsd.org", "pending"]]);
    });
    it("createAccount inserts staff as pending and students as active", async () => {
      mockState.respond = ({ table, operation }) => ({ data: table === "accounts" && operation === "insert" ? row("staff", "pending") : null, error: null });
      await supabaseDb.createAccount({ email: "A@esuhsd.org", name: "A", passwordHash: "h", role: "staff" });
      await supabaseDb.createAccount({ email: "k@students.esuhsd.org", name: "K", passwordHash: "h", role: "student" });
      const statuses = mockState.inserts.filter((i) => i.table === "accounts").map((i) => (i.row as { status: string }).status);
      expect(statuses).toEqual(["pending", "active"]);
    });
  });
});
