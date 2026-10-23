import { describe, expect, it } from "vitest";
import { pruneFailed, selectionSummary, selectionAfterBulk, selectionLabel, withSlipOverrides } from "../hours-roster/model";

describe("selectionSummary", () => {
  it("counts selections that the current view does not show", () => {
    const selected = new Set(["a@x.org", "b@x.org", "c@x.org"]);
    expect(selectionSummary(selected, ["a@x.org", "z@x.org"])).toEqual({ total: 3, hidden: 2 });
  });
  it("reports no hidden selections when all are in view", () => {
    expect(selectionSummary(new Set(["a@x.org"]), ["a@x.org"])).toEqual({ total: 1, hidden: 0 });
  });
});

describe("selectionLabel", () => {
  it("names hidden selections", () => {
    expect(selectionLabel({ total: 5, hidden: 2 })).toBe("5 selected (2 not shown)");
    expect(selectionLabel({ total: 5, hidden: 0 })).toBe("5 selected");
  });
});

describe("selectionAfterBulk", () => {
  it("keeps only failed students selected", () => {
    const next = selectionAfterBulk([{ email: "b@x.org", name: "B", error: "boom" }]);
    expect([...next]).toEqual(["b@x.org"]);
  });
  it("clears everything when nothing failed", () => {
    expect(selectionAfterBulk([]).size).toBe(0);
  });
});

describe("pruneFailed", () => {
  it("drops failures that are no longer selected", () => {
    const failed = [{ email: "a@x.org", name: "A" }, { email: "b@x.org", name: "B" }];
    expect(pruneFailed(failed, new Set(["b@x.org"]))).toEqual([{ email: "b@x.org", name: "B" }]);
    expect(pruneFailed(failed, new Set())).toEqual([]);
  });
});

describe("withSlipOverrides", () => {
  const row = (email: string, slipOnFile: boolean) => ({ email, slipOnFile }) as never;
  it("applies local overrides over server state and keeps untouched rows as-is", () => {
    const rows = [row("a@x.org", false), row("b@x.org", true)];
    const out = withSlipOverrides(rows, { "a@x.org": true, "b@x.org": false });
    expect(out.map((r) => r.slipOnFile)).toEqual([true, false]);
    expect(withSlipOverrides(rows, {})).toBe(rows);
  });
});
