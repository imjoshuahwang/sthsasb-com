import { describe, expect, it } from "vitest";
import { isDataRejection } from "../errors";
import { CREW_ERRORS, crewRejection, nextPractice, normalizeCrewEmails, validateCrewInput } from "../core/crews";

describe("validateCrewInput", () => {
  it("accepts a class crew and trims the name", () => {
    expect(validateCrewInput({ kind: "class", classYear: 2028, name: "  Class of 2028 " }))
      .toEqual({ kind: "class", classYear: 2028, clubName: null, name: "Class of 2028" });
  });
  it("accepts a club crew", () => {
    expect(validateCrewInput({ kind: "club", clubName: " Robotics ", name: "Robotics crew" }))
      .toEqual({ kind: "club", classYear: null, clubName: "Robotics", name: "Robotics crew" });
  });
  it("refuses with a 400 DataRejection", () => {
    const bad = [
      { kind: "class", name: "x" },
      { kind: "class", classYear: 1999, name: "x" },
      { kind: "class", classYear: 2028.5, name: "x" },
      { kind: "club", name: "x" },
      { kind: "club", clubName: " ", name: "x" },
      { kind: "club", clubName: "Robotics", classYear: 2028, name: "x" },
      { kind: "class", classYear: 2028, clubName: "Robotics", name: "x" },
      { kind: "class", classYear: 2028, name: "   " },
      { kind: "team", name: "x" },
    ];
    for (const input of bad) {
      let err: unknown;
      try { validateCrewInput(input as never); } catch (e) { err = e; }
      expect(isDataRejection(err), JSON.stringify(input)).toBe(true);
      expect((err as { status: number }).status).toBe(400);
    }
  });
});

describe("normalizeCrewEmails", () => {
  it("lowercases, trims and dedupes", () => {
    expect(normalizeCrewEmails([" A@x.org", "a@x.org", "b@x.org", ""])).toEqual(["a@x.org", "b@x.org"]);
  });
  it("refuses an empty list", () => {
    expect(() => normalizeCrewEmails([" "])).toThrow(/Select at least one student/);
  });
});

describe("crewRejection", () => {
  it("carries the catalog status and message", () => {
    const e = crewRejection("GZ030");
    expect(e.status).toBe(CREW_ERRORS.GZ030.status);
    expect(e.status).toBe(404);
    expect(crewRejection("GZ031").status).toBe(403);
    expect(isDataRejection(e)).toBe(true);
  });
});

describe("nextPractice", () => {
  const s = (id: string, startsAt: string, endsAt: string) => ({ id, startsAt, endsAt });
  const sessions = [
    s("c", "2026-11-03T22:00:00Z", "2026-11-03T23:00:00Z"),
    s("a", "2026-11-01T22:00:00Z", "2026-11-01T23:00:00Z"),
    s("b", "2026-11-02T22:00:00Z", "2026-11-02T23:00:00Z"),
  ];
  it("returns the earliest session that has not ended", () => {
    expect(nextPractice(sessions, new Date("2026-10-30T00:00:00Z"))?.id).toBe("a");
    expect(nextPractice(sessions, "2026-11-01T22:30:00Z")?.id).toBe("a");
    expect(nextPractice(sessions, new Date("2026-11-01T23:00:00Z").getTime())?.id).toBe("b");
  });
  it("returns null when all are over or none exist", () => {
    expect(nextPractice(sessions, "2027-01-01T00:00:00Z")).toBeNull();
    expect(nextPractice([], new Date())).toBeNull();
  });
});
