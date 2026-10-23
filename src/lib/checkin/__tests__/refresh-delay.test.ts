import { describe, expect, it } from "vitest";
import { MIN_REFRESH_MS, refreshDelayMs } from "../refresh-delay";

describe("refreshDelayMs", () => {
  it("waits the server's ms-until-rotation, never under the floor", () => {
    expect(refreshDelayMs({ refreshInMs: 22_000, failures: 0 })).toBe(22_000);
    expect(refreshDelayMs({ refreshInMs: 40, failures: 0 })).toBe(MIN_REFRESH_MS);
    expect(refreshDelayMs({ refreshInMs: -5, failures: 0 })).toBe(MIN_REFRESH_MS);
    expect(MIN_REFRESH_MS).toBeGreaterThanOrEqual(5_000);
  });

  it("backs off after failures, doubling to a cap, never under the floor", () => {
    const d = [1, 2, 3, 4, 5, 9].map((failures) => refreshDelayMs({ refreshInMs: 100, failures }));
    expect(d[0]).toBe(MIN_REFRESH_MS);
    for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThanOrEqual(d[i - 1]);
    expect(d[1]).toBe(MIN_REFRESH_MS * 2);
    expect(d[5]).toBeLessThanOrEqual(60_000);
  });
});
