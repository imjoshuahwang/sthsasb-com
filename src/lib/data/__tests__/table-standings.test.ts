import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { computeTableStandings, ltaWeeksDueSoFar, tableLeaderboardVisibleOf } from "../core/table-standings";
import { validateSetting } from "../core/school-calendar";
import { seedMockRoster } from "./seed-roster";

const actor = "advisor@esuhsd.org";
const rec = (tableId: string, weekStart: string) => ({ tableId, weekStart });
const t = (id: string, name = id) => ({ id, name });

describe("ltaWeeksDueSoFar (fixed clock)", () => {
  it("counts term Mondays before this week, plus this week once its Friday cutoff has passed", () => {
    expect(ltaWeeksDueSoFar("2027-01-20")).toBe(2); // Jan 4, 11; Jan 18 still open (Wed)
    expect(ltaWeeksDueSoFar("2027-01-22")).toBe(2); // Fri: still on time
    expect(ltaWeeksDueSoFar("2027-01-23")).toBe(3); // Sat: Jan 18 is now past
  });
  it("ignores a week whose Monday falls in the previous term", () => {
    expect(ltaWeeksDueSoFar("2027-01-02")).toBe(0); // Dec 28 belongs to the fall term
    expect(ltaWeeksDueSoFar("2027-01-04")).toBe(0); // first week just started
  });
  it("restarts in the fall term", () => {
    expect(ltaWeeksDueSoFar("2026-07-13")).toBe(1); // Jul 6 only
  });
});

describe("computeTableStandings", () => {
  const today = "2027-01-20";
  const tables = [t("a", "Alder"), t("b", "Birch"), t("c", "Cedar"), t("d", "Dogwood")];

  it("counts done this term only, with a ring fraction of done over weeks so far", () => {
    const rows = computeTableStandings([t("a")], [rec("a", "2027-01-04"), rec("a", "2026-12-28"), rec("a", "2026-11-02")], today);
    expect(rows[0]).toMatchObject({ tableId: "a", done: 1, dueSoFar: 2, fraction: 0.5 });
  });

  it("never lets the ring pass full when this week is done early", () => {
    const rows = computeTableStandings([t("a")], [rec("a", "2027-01-04"), rec("a", "2027-01-11"), rec("a", "2027-01-18")], today);
    expect(rows[0]).toMatchObject({ done: 3, dueSoFar: 3, fraction: 1 });
  });

  it("has a zero ring, not NaN, before any week is due", () => {
    const rows = computeTableStandings([t("a")], [], "2027-01-04");
    expect(rows[0]).toMatchObject({ done: 0, dueSoFar: 0, fraction: 0 });
  });

  it("ranks by LTAs run, ties share a rank, stable by name", () => {
    const rows = computeTableStandings(
      [t("b", "Birch"), t("a", "Alder"), t("c", "Cedar"), t("d", "Dogwood")],
      [rec("b", "2027-01-04"), rec("b", "2027-01-11"), rec("a", "2027-01-04"), rec("a", "2027-01-11"), rec("c", "2027-01-04")],
      today,
    );
    expect(rows.map((r) => [r.name, r.done, r.rank])).toEqual([["Alder", 2, 1], ["Birch", 2, 1], ["Cedar", 1, 3], ["Dogwood", 0, 4]]);
  });

  it("flags the bottom third as keepGoing, never the leaders and never a field-wide tie", () => {
    const rows = computeTableStandings(tables, [rec("a", "2027-01-04"), rec("a", "2027-01-11"), rec("b", "2027-01-04"), rec("c", "2027-01-04")], today);
    expect(rows.map((r) => [r.name, r.keepGoing])).toEqual([["Alder", false], ["Birch", false], ["Cedar", false], ["Dogwood", true]]);
    const flat = computeTableStandings(tables, [], today);
    expect(flat.every((r) => !r.keepGoing)).toBe(true);
    expect(computeTableStandings([t("a"), t("b")], [rec("a", "2027-01-04")], today).every((r) => !r.keepGoing)).toBe(true);
  });

  it("carries no hours and no negative label", () => {
    const keys = Object.keys(computeTableStandings(tables, [], today)[0]);
    expect(keys.sort()).toEqual(["done", "dueSoFar", "fraction", "keepGoing", "name", "rank", "tableId"]);
  });
});

describe("leaderboard setting", () => {
  it("defaults to visible; only an explicit false hides it", () => {
    expect([tableLeaderboardVisibleOf({}), tableLeaderboardVisibleOf({ table_leaderboard_visible: "no" }), tableLeaderboardVisibleOf({ table_leaderboard_visible: false })]).toEqual([true, true, false]);
  });
  it("validates as a boolean", () => {
    expect(() => validateSetting("table_leaderboard_visible", false)).not.toThrow();
    expect(() => validateSetting("table_leaderboard_visible", "false")).toThrow();
  });
  it("migration 0055 allows the key with a boolean check", () => {
    const sql = readFileSync("supabase/migrations/0055_table_standings.sql", "utf8");
    expect(sql).toContain("'table_leaderboard_visible'");
    expect(sql).toContain("jsonb_typeof(value) = 'boolean'");
  });
});

describe("getTableStandings (mock)", () => {
  beforeEach(() => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    seedMockRoster("a.student@students.esuhsd.org", "11111111");
  });

  it("reads tables and LTA records for the fixed day", async () => {
    const a = await mockDb.createTable({ name: "Alder", actor });
    await mockDb.createTable({ name: "Birch", actor });
    await mockDb.setLtaStatus({ tableId: a.id, weekKey: "2027-01-04", done: true, actor });
    await mockDb.setLtaStatus({ tableId: a.id, weekKey: "2026-12-28", done: true, actor });
    const s = await mockDb.getTableStandings({ today: "2027-01-20" });
    expect(s.leaderboardVisible).toBe(true);
    expect(s.rows.map((r) => [r.name, r.done, r.dueSoFar, r.rank])).toEqual([["Alder", 1, 2, 1], ["Birch", 0, 2, 2]]);
  });

  it("the advisor setting hides the leaderboard but keeps the rings", async () => {
    const a = await mockDb.createTable({ name: "Alder", actor });
    await mockDb.setLtaStatus({ tableId: a.id, weekKey: "2027-01-04", done: true, actor });
    await mockDb.setTableLeaderboardVisible({ visible: false, actor });
    expect(await mockDb.getTableLeaderboardVisible()).toBe(false);
    const s = await mockDb.getTableStandings({ today: "2027-01-20" });
    expect(s.leaderboardVisible).toBe(false);
    expect(s.rows[0]).toMatchObject({ done: 1, dueSoFar: 2 });
    await mockDb.setTableLeaderboardVisible({ visible: true, actor });
    expect(await mockDb.getTableLeaderboardVisible()).toBe(true);
  });
});
