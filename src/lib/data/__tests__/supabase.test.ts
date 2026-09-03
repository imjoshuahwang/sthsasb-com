import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({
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
        insert: () => { operation = "insert"; return query; },
        update: () => { operation = "update"; return query; },
        upsert: () => { operation = "upsert"; return query; },
        delete: () => { operation = "delete"; return query; },
        eq: () => query,
        in: () => query,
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

  it("does not report an attendance undo as successful when deleting its hours fails", async () => {
    const operations: string[] = [];
    mockState.respond = ({ table, operation }) => {
      operations.push(`${table}:${operation}`);
      if (table === "triage_history" && operation === "select") {
        return {
          data: {
            id: "history-1", session_id: "session-1", card_id: "att:signup-1",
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
      if (table === "hours_entries" && operation === "delete") {
        return { data: null, error: { message: "permission denied" } };
      }
      return { data: null, error: null };
    };

    await expect(supabaseDb.undoTriageDecision({
      historyId: "history-1",
      actor: "admin@sths.org",
    })).rejects.toThrow("hours_entries delete failed: permission denied");
    expect(operations).not.toContain("audit_log:insert");
    expect(operations).not.toContain("triage_history:update");
  });
});
