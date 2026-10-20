import { afterEach, describe, expect, it, vi } from "vitest";
import { seedShift } from "../dates";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  vi.resetModules();
});

describe("seedShift", () => {
  it("anchors day offsets to the UTC day of the given now", () => {
    const now = new Date("2031-03-10T15:45:00Z");
    expect(seedShift(0, 18.5, 1.5, now)).toEqual({
      startsAt: "2031-03-10T18:30:00.000Z", endsAt: "2031-03-10T20:00:00.000Z",
    });
    expect(seedShift(-2, 14, 3, now).startsAt).toBe("2031-03-08T14:00:00.000Z");
    expect(seedShift(3, 23, 2, now).endsAt).toBe("2031-03-14T01:00:00.000Z");
  });
});

describe("mock seed calendar", () => {
  async function seededShifts(at: string) {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(at));
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    vi.resetModules();
    const { mockDb } = await import("../../mock");
    return mockDb.listOpportunities({ includeHidden: true });
  }

  it.each(["2026-08-20T09:00:00Z", "2031-03-10T15:45:00Z", "2040-12-31T23:59:00Z"])(
    "always has past, today and upcoming shifts when the clock reads %s", async (at) => {
      const shifts = await seededShifts(at);
      const now = new Date(at).getTime();
      const today = at.slice(0, 10);
      expect(shifts.some((o) => Date.parse(o.endsAt) < now)).toBe(true);
      expect(shifts.some((o) => o.startsAt.slice(0, 10) === today)).toBe(true);
      expect(shifts.some((o) => o.status === "open" && Date.parse(o.startsAt) > now)).toBe(true);
    });
});
