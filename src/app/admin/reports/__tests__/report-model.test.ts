import { describe, expect, it } from "vitest";
import { mockDb } from "@/lib/data/mock";
import { seedMockRoster } from "@/lib/data/__tests__/seed-roster";
import type { Opportunity, ResolvedSignup, StudentSummary } from "@/lib/types";
import { hoursRows, parseFilters, shiftsInScope, signupRows } from "../report-model";

const opp = (id: string, eventId: string, startsAt: string, status: Opportunity["status"] = "open") =>
  ({ id, eventId, title: `Shift ${id}`, startsAt, status }) as Opportunity;
const su = (id: string, oppId: string, email: string, slot: "confirmed" | "waitlist", attended: boolean | null = null): ResolvedSignup =>
  ({ id, opportunityId: oppId, studentEmail: email, studentName: email.split("@")[0], state: "active", attended, slot, position: 1 }) as ResolvedSignup;

describe("parseFilters", () => {
  it("defaults the view and drops junk", () => {
    expect(parseFilters({ view: "x", from: "nope", grade: "13" })).toEqual({ view: "coming", eventId: undefined, from: undefined, to: undefined, grade: undefined });
    expect(parseFilters({ view: "hours", grade: "10", from: "2026-10-01" })).toMatchObject({ view: "hours", grade: 10, from: "2026-10-01" });
  });
});

describe("shiftsInScope", () => {
  const opps = [
    opp("a", "e1", "2026-10-05T16:00:00Z"),
    opp("b", "e2", "2026-10-06T16:00:00Z"),
    opp("c", "e1", "2026-10-07T16:00:00Z", "draft"),
    opp("d", "e1", "2026-10-08T03:00:00Z"), // 8 pm Pacific on the 7th
  ];
  it("filters by event and school-day range, never drafts", () => {
    expect(shiftsInScope(opps, { view: "coming", eventId: "e1" }).map((o) => o.id)).toEqual(["a", "d"]);
    expect(shiftsInScope(opps, { view: "coming", from: "2026-10-06", to: "2026-10-07" }).map((o) => o.id)).toEqual(["b", "d"]);
  });
});

describe("signupRows", () => {
  const shifts = [opp("a", "e1", "2026-10-05T16:00:00Z")];
  const people = new Map([
    ["s1@x", { name: "S1", gradeLevel: 9 as const, totalHours: 0 }],
    ["s2@x", { name: "S2", gradeLevel: 10 as const, totalHours: 0 }],
  ]);
  const signups = [su("1", "a", "s1@x", "confirmed", true), su("2", "a", "s2@x", "waitlist"), su("3", "a", "staff@x", "confirmed", true)];
  const base = { shifts, signups, eventNames: new Map([["e1", "Homecoming"]]), people };
  it("lists confirmed and waitlist, skipping non-students", () => {
    const rows = signupRows({ ...base, view: "coming" });
    expect(rows.map((r) => [r.email, r.status, r.event])).toEqual([["s1@x", "Confirmed", "Homecoming"], ["s2@x", "Waitlist 1", "Homecoming"]]);
  });
  it("attended keeps attended=true only; grade filter applies", () => {
    expect(signupRows({ ...base, view: "attended" }).map((r) => r.email)).toEqual(["s1@x"]);
    expect(signupRows({ ...base, view: "coming", grade: 10 }).map((r) => r.email)).toEqual(["s2@x"]);
  });
});

describe("signupRows reflections", () => {
  const shifts = [opp("a", "e1", "2026-10-05T16:00:00Z")];
  const people = new Map([["s1@x", { name: "S1", gradeLevel: 9 as const, totalHours: 0 }]]);
  const base = { shifts, eventNames: new Map([["e1", "Homecoming"]]), people, view: "attended" as const };
  it("carries the reflection and when it was written; empty when none", () => {
    const withText = { ...su("1", "a", "s1@x", "confirmed", true), reflection: "Ran the table", reflectedAt: "2026-10-06T01:00:00Z" } as ResolvedSignup;
    expect(signupRows({ ...base, signups: [withText] })[0]).toMatchObject({ reflection: "Ran the table", reflectedAt: "2026-10-05" });
    expect(signupRows({ ...base, signups: [su("1", "a", "s1@x", "confirmed", true)] })[0]).toMatchObject({ reflection: "", reflectedAt: "" });
  });
});

describe("hoursRows", () => {
  it("passes totals through (2dp) and filters by grade", () => {
    const students = [
      { email: "b@x", name: "B", totalHours: 2.5, gradeLevel: 9 },
      { email: "a@x", name: "A", totalHours: 1.25, gradeLevel: 10 },
    ] as StudentSummary[];
    expect(hoursRows(students, 30).map((r) => [r.email, r.hours, r.goal])).toEqual([["a@x", 1.25, 30], ["b@x", 2.5, 30]]);
    expect(hoursRows(students, 30, 9).map((r) => r.email)).toEqual(["b@x"]);
  });
});

describe("hoursRows against the student totals source", () => {
  it("matches getStudentTotal and the leaderboard source for every fixture student", async () => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    for (const [email, hours] of [["r1@students.sths.org", 2.5], ["r2@students.sths.org", 4.25]] as const) {
      seedMockRoster(email);
      await mockDb.adjustHours({ studentEmail: email, hours, actor: "a@sths.org" });
    }
    const students = await mockDb.listStudents();
    const rows = hoursRows(students, 25);
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) expect(r.hours).toBe(Math.round((await mockDb.getStudentTotal(r.email)) * 100) / 100);
    expect(rows.find((r) => r.email === "r2@students.sths.org")?.hours).toBe(4.25);
  });
});
