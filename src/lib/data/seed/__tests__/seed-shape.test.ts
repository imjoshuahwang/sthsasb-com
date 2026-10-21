import { afterEach, describe, expect, it, vi } from "vitest";

const NOW = "2026-10-21T19:00:00Z"; // Wednesday noon in Los Angeles

function pacificWeekday(iso: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", weekday: "short" }).format(new Date(iso));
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
  it.each([NOW, "2026-10-24T19:00:00Z", "2026-12-06T19:00:00Z"])("every shift falls Mon-Fri in Los Angeles (clock %s)", async (at) => {
    const { store } = await load(at);
    for (const o of store().opportunities) {
      expect(["Mon", "Tue", "Wed", "Thu", "Fri"]).toContain(pacificWeekday(o.startsAt));
    }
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
