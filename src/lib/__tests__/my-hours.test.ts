import { describe, expect, it } from "vitest";
import { buildLeaderboard } from "../data/derive";
import { hoursProgress, ownRank, ownRankFromBoard, unseenCount } from "../my-hours";

describe("hoursProgress", () => {
  it("says how many hours are left", () => {
    expect(hoursProgress(17, 25)).toEqual({ pct: 68, remaining: 8, label: "17 of 25 hours, 8 to go" });
  });
  it("caps at the goal and says so", () => {
    expect(hoursProgress(30, 25)).toEqual({ pct: 100, remaining: 0, label: "30 of 25 hours, goal met" });
  });
  it("keeps quarter hours", () => {
    expect(hoursProgress(16.25, 25).label).toBe("16.25 of 25 hours, 8.75 to go");
  });
});

describe("ownRank", () => {
  const rows = [
    { email: "a@students.sths.org", displayName: "A", hours: 10 },
    { email: "b@students.sths.org", displayName: "B", hours: 7 },
    { email: "c@students.sths.org", displayName: "C", hours: 7 },
    { email: "d@students.sths.org", displayName: "D", hours: 1 },
    { email: "e@students.sths.org", displayName: "E", hours: 0 },
  ];
  it("ranks case-insensitively, ties share a rank", () => {
    expect(ownRank(rows, " D@Students.sths.org ")).toEqual({ rank: 4, hours: 1, of: 4 });
    expect(ownRank(rows, "c@students.sths.org")?.rank).toBe(2);
  });
  it("is null with no hours or not on the list", () => {
    expect(ownRank(rows, "e@students.sths.org")).toBeNull();
    expect(ownRank(rows, "z@students.sths.org")).toBeNull();
  });
});

describe("ownRankFromBoard", () => {
  const people = [10, 7, 7, 1, 0].map((totalHours, i) => ({
    email: `s${i}@students.esuhsd.org`, name: `S${i}`, totalHours, gradeLevel: null, studentId: null,
    asbPeriod: null, officerScope: "none" as const, officerRole: null, accountStatus: "none" as const,
  }));
  const board = buildLeaderboard(people);
  it("exposes no emails in the cached board", () => {
    expect(JSON.stringify(board)).not.toContain("@");
  });
  it("matches ownRank for every student, ties share a rank", () => {
    for (const p of people) {
      const viaRoster = ownRank(people.map((q) => ({ email: q.email, hours: q.totalHours })), p.email);
      expect(ownRankFromBoard(board.earnerHours, p.totalHours)).toEqual(viaRoster);
    }
    expect(ownRankFromBoard(board.earnerHours, 7)).toEqual({ rank: 2, hours: 7, of: 4 });
  });
  it("own rank agrees with the top rows of the board", () => {
    expect(ownRankFromBoard(board.earnerHours, board.top[0].hours)?.rank).toBe(1);
  });
});

describe("unseenCount", () => {
  const items = [{ at: "2026-10-02T00:00:00Z" }, { at: "2026-10-01T00:00:00Z" }];
  it("counts everything when nothing was seen", () => expect(unseenCount(items, null)).toBe(2));
  it("counts only newer than the seen mark", () => expect(unseenCount(items, "2026-10-01T00:00:00Z")).toBe(1));
});
