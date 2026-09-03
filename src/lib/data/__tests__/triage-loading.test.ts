import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startTriageIndependentReads, supabaseDb } from "../supabase";

const clientMock = vi.hoisted(() => {
  const from = vi.fn();
  return {
    from,
    createClient: vi.fn(() => ({ from: (...args: unknown[]) => from(...args) })),
  };
});

vi.mock("@supabase/supabase-js", () => ({ createClient: clientMock.createClient }));

beforeEach(() => {
  clientMock.from.mockReset();
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://test.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-service-role-key");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

function independentReadSpies(started: string[]) {
  vi.spyOn(supabaseDb, "listClubForms").mockImplementation(async () => {
    started.push("clubs");
    return [];
  });
  vi.spyOn(supabaseDb, "leaderboard").mockImplementation(async () => {
    started.push("leaderboard");
    return { classStandings: [] } as never;
  });
  vi.spyOn(supabaseDb, "listHoursRequests").mockImplementation(async () => {
    started.push("hours requests");
    return [];
  });
}

function configureTables(
  started: string[],
  options: {
    signupResult?: { data: unknown[] | null; error: { message: string } | null };
    decidedResult?: { data: { card_id: string }[] | null; error: { message: string } | null };
    snoozedResult?: { data: { card_id: string }[] | null; error: { message: string } | null };
  } = {},
) {
  const signupResult = options.signupResult ?? { data: [], error: null };
  const decidedResult = options.decidedResult ?? { data: [], error: null };
  const snoozedResult = options.snoozedResult ?? { data: [], error: null };

  clientMock.from.mockImplementation((table: string) => {
    started.push(table);
    if (table === "triage_decisions") {
      return { select: () => Promise.resolve(decidedResult) };
    }
    if (table === "triage_snoozes") {
      return { select: () => ({ gt: () => Promise.resolve(snoozedResult) }) };
    }
    if (table === "signups") {
      let ids: string[] = [];
      const query = {
        select: () => query,
        eq: () => query,
        in: (_column: string, values: string[]) => {
          ids = values;
          return query;
        },
        order: () => query,
        range: () => Promise.resolve({ ...signupResult, ids }),
      };
      return query;
    }
    throw new Error(`Unexpected table: ${table}`);
  });
}

function opportunity(id: string) {
  return {
    id,
    eventId: `event-${id}`,
    title: `Shift ${id}`,
    description: "Help with the event.",
    location: "Room 803",
    category: "Events",
    startsAt: "2099-09-15T22:00:00.000Z",
    endsAt: "2099-09-16T00:00:00.000Z",
    capacity: 10,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    status: "draft" as const,
    createdBy: "advisor@example.com",
    createdAt: "2026-09-01T00:00:00.000Z",
    confirmedCount: 0,
    waitlistCount: 0,
    spotsLeft: 10,
  };
}

describe("triage data loading", () => {
  it("starts every read that does not require opportunity ids together", () => {
    const calls: string[] = [];
    vi.spyOn(supabaseDb, "listClubForms").mockImplementation(async () => {
      calls.push("clubs");
      return [];
    });
    vi.spyOn(supabaseDb, "leaderboard").mockImplementation(async () => {
      calls.push("leaderboard");
      return { classStandings: [] } as never;
    });
    vi.spyOn(supabaseDb, "listHoursRequests").mockImplementation(async () => {
      calls.push("hours requests");
      return [];
    });

    const sb = {
      from(table: string) {
        calls.push(table);
        return {
          select() {
            return {
              gt() {
                return Promise.resolve({ data: [], error: null });
              },
            };
          },
        };
      },
    };

    startTriageIndependentReads(sb as never);

    expect(calls).toEqual([
      "clubs",
      "leaderboard",
      "triage_decisions",
      "triage_snoozes",
      "hours requests",
    ]);
  });

  it("skips the signup table when there are no opportunities", async () => {
    const started: string[] = [];
    independentReadSpies(started);
    configureTables(started);
    vi.spyOn(supabaseDb, "listOpportunities").mockResolvedValue([]);

    await expect(supabaseDb.listTriageCards()).resolves.toEqual([]);

    expect(started).toEqual([
      "clubs",
      "leaderboard",
      "triage_decisions",
      "triage_snoozes",
      "hours requests",
    ]);
    expect(clientMock.from).not.toHaveBeenCalledWith("signups");
  });

  it("waits for opportunity ids before starting one bulk signup read", async () => {
    const started: string[] = [];
    independentReadSpies(started);
    configureTables(started);
    let resolveOpportunities!: (value: ReturnType<typeof opportunity>[]) => void;
    const opportunities = new Promise<ReturnType<typeof opportunity>[]>((resolve) => {
      resolveOpportunities = resolve;
    });
    vi.spyOn(supabaseDb, "listOpportunities").mockReturnValue(opportunities);

    const load = supabaseDb.listTriageCards();
    expect(started).toEqual([
      "clubs",
      "leaderboard",
      "triage_decisions",
      "triage_snoozes",
      "hours requests",
    ]);
    expect(clientMock.from).not.toHaveBeenCalledWith("signups");

    resolveOpportunities([opportunity("one"), opportunity("two")]);
    await expect(load).resolves.toEqual([]);

    expect(started).toEqual([
      "clubs",
      "leaderboard",
      "triage_decisions",
      "triage_snoozes",
      "hours requests",
      "signups",
    ]);
    expect(clientMock.from).toHaveBeenCalledWith("signups");
  });

  it("surfaces a bulk signup failure after all independent reads have started", async () => {
    const started: string[] = [];
    independentReadSpies(started);
    configureTables(started, {
      signupResult: { data: null, error: { message: "connection reset" } },
    });
    vi.spyOn(supabaseDb, "listOpportunities").mockResolvedValue([opportunity("one")]);

    await expect(supabaseDb.listTriageCards()).rejects.toThrow(
      "signups select failed: connection reset",
    );
    expect(started.slice(0, 5)).toEqual([
      "clubs",
      "leaderboard",
      "triage_decisions",
      "triage_snoozes",
      "hours requests",
    ]);
    expect(started[5]).toBe("signups");
  });

  it("surfaces a triage-decision read failure", async () => {
    const started: string[] = [];
    independentReadSpies(started);
    configureTables(started, {
      decidedResult: { data: null, error: { message: "decision access denied" } },
    });
    vi.spyOn(supabaseDb, "listOpportunities").mockResolvedValue([]);

    await expect(supabaseDb.listTriageCards()).rejects.toThrow(
      "triage_decisions list failed: decision access denied",
    );
  });

  it("surfaces a triage-snooze read failure", async () => {
    const started: string[] = [];
    independentReadSpies(started);
    configureTables(started, {
      snoozedResult: { data: null, error: { message: "snooze access denied" } },
    });
    vi.spyOn(supabaseDb, "listOpportunities").mockResolvedValue([]);

    await expect(supabaseDb.listTriageCards()).rejects.toThrow(
      "triage_snoozes list failed: snooze access denied",
    );
  });
});
