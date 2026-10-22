import { describe, expect, it } from "vitest";
import { pickDefaultOpportunity } from "../default-opportunity";

const NOW = new Date("2026-10-22T20:00:00Z"); // 1pm Oct 22 in Los Angeles
const opp = (id: string, startsAt: string) => ({ id, startsAt });

describe("pickDefaultOpportunity", () => {
  it("prefers the first event today in school time", () => {
    const items = [
      opp("old", "2026-09-01T22:00:00Z"),
      opp("late-today", "2026-10-23T05:30:00Z"), // 10:30pm Oct 22 PDT
      opp("early-today", "2026-10-22T15:00:00Z"),
      opp("tomorrow", "2026-10-23T22:00:00Z"),
    ];
    expect(pickDefaultOpportunity(items, NOW)).toBe("early-today");
  });

  it("else the next upcoming event", () => {
    const items = [
      opp("old", "2026-09-01T22:00:00Z"),
      opp("later", "2026-11-05T22:00:00Z"),
      opp("next", "2026-10-25T22:00:00Z"),
    ];
    expect(pickDefaultOpportunity(items, NOW)).toBe("next");
  });

  it("else the most recent past event", () => {
    const items = [opp("oldest", "2026-08-01T22:00:00Z"), opp("recent", "2026-10-20T22:00:00Z")];
    expect(pickDefaultOpportunity(items, NOW)).toBe("recent");
  });

  it("returns undefined for an empty list", () => {
    expect(pickDefaultOpportunity([], NOW)).toBeUndefined();
  });
});
