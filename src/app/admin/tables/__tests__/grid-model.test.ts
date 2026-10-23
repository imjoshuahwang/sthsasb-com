import { describe, expect, it } from "vitest";
import { buildLtaGrid, buildRotaRows, termWeeks, upcomingWeeks } from "../grid-model";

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
      { tableId: "a", cells: [{ weekKey: "2026-10-12", done: false, planned: false }, { weekKey: "2026-10-19", done: true, planned: false }] },
      { tableId: "b", cells: [{ weekKey: "2026-10-12", done: false, planned: false }, { weekKey: "2026-10-19", done: false, planned: false }] },
    ]);
  });
});

describe("upcomingWeeks and buildRotaRows", () => {
  it("lists the Mondays after this week", () => {
    expect(upcomingWeeks("2026-10-22", 2)).toEqual(["2026-10-26", "2026-11-02"]);
  });
  it("lands each rota week on Tuesday, falling back to Thursday when Tuesday is skipped", () => {
    const rows = buildRotaRows(["2026-10-26", "2026-11-02", "2026-11-09"], [
      { tableId: "a", weekStart: "2026-10-26" }, { tableId: "b", weekStart: "2026-11-02" },
    ], new Set(["2026-11-03"]));
    expect(rows.map((r) => [r.tableId, r.ltaDate])).toEqual([["a", "2026-10-27"], ["b", "2026-11-05"], [null, null]]);
    expect(rows[1].days).toEqual([
      { day: "2026-11-03", weekday: "Tue", skipped: true }, { day: "2026-11-05", weekday: "Thu", skipped: false },
    ]);
  });
  it("has no date when both days are skipped", () => {
    const [row] = buildRotaRows(["2026-10-26"], [{ tableId: "a", weekStart: "2026-10-26" }], new Set(["2026-10-27", "2026-10-29"]));
    expect(row.ltaDate).toBeNull();
  });
  it("flags planned grid cells from the rota", () => {
    const [row] = buildLtaGrid([{ id: "a" }], [], ["2026-10-26", "2026-11-02"], [{ tableId: "a", weekStart: "2026-11-02" }]);
    expect(row.cells.map((c) => c.planned)).toEqual([false, true]);
  });
});
