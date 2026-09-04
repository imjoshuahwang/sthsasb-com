import { describe, expect, it } from "vitest";
import { boundedDamerauLevenshtein, createRosterIndex, searchRoster, visibleRosterSearchResults } from "../student-search";

const roster = createRosterIndex([
  { name: "Maya Patel", email: "maya.patel@students.esuhsd.org" },
  { name: "Mia Park", email: "mia.park@students.esuhsd.org" },
  { name: "Liam Chen", email: "liam.chen@students.esuhsd.org" },
]);

describe("student roster search", () => {
  it("ranks an exact name ahead of other matches", () => {
    expect(searchRoster(roster, "Maya Patel").map((match) => [match.item.name, match.rank]))
      .toEqual([["Maya Patel", 0]]);
  });

  it("finds email text without a request or package", () => {
    expect(searchRoster(roster, "liam.chen@")[0]?.item.email).toBe("liam.chen@students.esuhsd.org");
  });

  it("treats adjacent transposition as one bounded typo", () => {
    expect(boundedDamerauLevenshtein("maya", "myaa", 1)).toBe(1);
    expect(searchRoster(roster, "Myaa")[0]).toMatchObject({ item: { name: "Maya Patel" }, rank: 3 });
  });

  it("finds a one-letter omission", () => {
    expect(searchRoster(roster, "Lim")[0]).toMatchObject({ item: { name: "Liam Chen" }, rank: 3 });
  });

  it("returns no match for unrelated input", () => {
    expect(searchRoster(roster, "zzzxq")).toEqual([]);
  });

  it("limits the keyboard-addressable result list to rendered options", () => {
    const largeRoster = createRosterIndex(Array.from({ length: 8 }, (_, index) => ({
      name: `Student ${index + 1}`,
      email: `student${index + 1}@students.esuhsd.org`,
    })));

    const matches = searchRoster(largeRoster, "student");
    const visible = visibleRosterSearchResults(matches);

    expect(matches).toHaveLength(8);
    expect(visible).toHaveLength(7);
    expect(visible.map((match) => match.item.email)).toEqual(matches.slice(0, 7).map((match) => match.item.email));
  });
});
