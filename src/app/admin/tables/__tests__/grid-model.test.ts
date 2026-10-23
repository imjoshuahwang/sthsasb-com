import { describe, expect, it } from "vitest";
import { buildLtaGrid, termWeeks } from "../grid-model";

describe("termWeeks", () => {
  it("lists Mondays from the first one in the term through this week", () => {
    // Fall term starts Wed 2026-07-01; first Monday is 07-06. 2026-07-22 is a Wednesday in week 07-20.
    expect(termWeeks("2026-07-22")).toEqual(["2026-07-06", "2026-07-13", "2026-07-20"]);
  });
  it("starts spring on the first Monday on or after Jan 1", () => {
    expect(termWeeks("2026-01-14")).toEqual(["2026-01-05", "2026-01-12"]);
    expect(termWeeks("2027-01-04")).toEqual(["2027-01-04"]);
  });
  it("is just the current week when the term's first Monday is later", () => {
    expect(termWeeks("2026-07-02")).toEqual(["2026-06-29"]);
  });
});

describe("buildLtaGrid", () => {
  const tables = [{ id: "a", name: "Blue" }, { id: "b", name: "Red" }];
  const weeks = ["2026-10-12", "2026-10-19"];
  it("marks a cell done only for a record on that table and week", () => {
    const grid = buildLtaGrid(tables, [{ tableId: "a", weekStart: "2026-10-19" }, { tableId: "b", weekStart: "2026-09-28" }], weeks);
    expect(grid).toEqual([
      { tableId: "a", cells: [{ weekKey: "2026-10-12", done: false }, { weekKey: "2026-10-19", done: true }] },
      { tableId: "b", cells: [{ weekKey: "2026-10-12", done: false }, { weekKey: "2026-10-19", done: false }] },
    ]);
  });
});
