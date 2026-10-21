import { afterEach, describe, expect, it, vi } from "vitest";

const NOW = "2026-10-21T19:00:00Z"; // Wednesday noon in Los Angeles

function pacificWeekday(iso: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short" }).format(new Date(iso));
}

function pacificClock(iso: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hourCycle: "h23", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

async function load(at = NOW) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(at));
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  vi.resetModules();
  return import("../../mock/store");
}

afterEach(() => {
  vi.useRealTimers();
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  vi.resetModules();
});

describe("seed shape: a real school week", () => {
  it.each([
    NOW, "2026-10-24T19:00:00Z", "2026-12-06T19:00:00Z",
    "2026-10-24T06:30:00Z", // Fri 23:30 PT, already Saturday in UTC
    "2026-11-01T19:00:00Z", "2026-03-08T19:00:00Z", // DST edges
    "2026-10-31T19:00:00Z", "2026-11-02T01:00:00Z",
  ])("every shift is Mon-Fri at a school hour in Los Angeles, none colliding (clock %s)", async (at) => {
    const { store } = await load(at);
    const ops = store().opportunities;
    for (const o of ops) {
      expect(["Mon", "Tue", "Wed", "Thu", "Fri"]).toContain(pacificWeekday(o.startsAt));
      expect(["07:30", "11:30", "15:30"]).toContain(pacificClock(o.startsAt));
    }
    expect(new Set(ops.map((o) => o.startsAt)).size).toBe(ops.length);
  });

  it("keeps the past shift in the past and open shifts upcoming across a DST change", async () => {
    const { store } = await load("2026-11-02T01:00:00Z"); // Sun 18:00 PST, day after fall-back
    const now = Date.parse("2026-11-02T01:00:00Z");
    const ops = store().opportunities;
    expect(ops.find((o) => o.status === "closed")!.endsAt < new Date(now).toISOString()).toBe(true);
    expect(ops.filter((o) => o.status === "open" && o.title !== "Football Game Concessions").every((o) => Date.parse(o.startsAt) > now)).toBe(true);
  });

  it("dates createdAt and audit relative to now, never in the future", async () => {
    const { store } = await load();
    const s = store();
    const now = Date.parse(NOW);
    const stamps = [
      ...s.opportunities.map((o) => o.createdAt), ...s.audit.map((a) => a.at),
      ...s.signups.map((x) => x.createdAt), ...s.hours.map((h) => h.createdAt),
    ];
    for (const t of stamps) {
      expect(Date.parse(t)).toBeLessThanOrEqual(now);
      expect(now - Date.parse(t)).toBeLessThan(30 * 86_400_000);
    }
  });

  it("has a pending hours request, a student message and paperwork", async () => {
    const { store } = await load();
    const s = store();
    expect(s.hoursRequests.some((r) => r.status === "pending")).toBe(true);
    expect(s.studentMessages.length).toBeGreaterThan(0);
    expect(s.paperwork.length).toBeGreaterThan(0);
  });

  it("resetMockStore restores the seed", async () => {
    const { store, resetMockStore } = await load();
    const before = store().opportunities.length;
    store().opportunities.length = 0;
    store().paperwork.length = 0;
    resetMockStore();
    expect(store().opportunities).toHaveLength(before);
    expect(store().paperwork.length).toBeGreaterThan(0);
  });
});
