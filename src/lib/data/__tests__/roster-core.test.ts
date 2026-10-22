import { describe, expect, it } from "vitest";
import { planRosterImport, type RosterImportRow, type RosterRecord } from "../core/roster";

const D = "students.esuhsd.org";
const row = (n: number, over: Partial<RosterImportRow> = {}): RosterImportRow => ({
  email: `kid${n}@${D}`, studentId: String(10000 + n), firstName: `Kid${n}`, lastName: "Test", gradeLevel: 10, ...over,
});
const rec = (n: number, over: Partial<RosterRecord> = {}): RosterRecord => ({
  email: `kid${n}@${D}`, studentId: String(10000 + n), firstName: `Kid${n}`, lastName: "Test", preferredName: null,
  gradeLevel: 10, active: true, source: "csv", importBatch: null, ...over,
});
const plan = (rows: RosterImportRow[], existing: RosterRecord[], extra: { dryRun?: boolean; diffHash?: string } = {}) =>
  planRosterImport({ rows, existing, dryRun: extra.dryRun ?? true, diffHash: extra.diffHash, batchId: "b1" });

describe("planRosterImport", () => {
  it("dry run reports new, changed, unchanged, deactivated and writes nothing", () => {
    const existing = [rec(1), rec(2), rec(3)];
    const { diff, next } = plan([row(1), row(2, { gradeLevel: 11 }), row(4)], existing);
    expect(next).toBeNull();
    expect(diff.new).toEqual([`kid4@${D}`]);
    expect(diff.changed).toEqual([{ email: `kid2@${D}`, fields: ["grade_level"] }]);
    expect(diff.unchanged).toBe(1);
    expect(diff.deactivated).toEqual([`kid3@${D}`]);
    expect(existing[2].active).toBe(true);
  });

  it("commit applies the diff, never deletes, and deactivates missing students", () => {
    const existing = [rec(1), rec(3)];
    const { diff } = plan([row(1), row(4)], existing);
    const res = plan([row(1), row(4)], existing, { dryRun: false, diffHash: diff.hash });
    const byEmail = new Map(res.next!.map((r) => [r.email, r]));
    expect(byEmail.size).toBe(3);
    expect(byEmail.get(`kid3@${D}`)!.active).toBe(false);
    expect(byEmail.get(`kid4@${D}`)).toMatchObject({ active: true, source: "csv", importBatch: "b1", gradeLevel: 10 });
    expect(res.diff.batch).toBe("b1");
  });

  it("reactivates an inactive student that is back in the file", () => {
    const existing = [rec(1, { active: false })];
    const { diff } = plan([row(1)], existing);
    expect(diff.changed).toEqual([{ email: `kid1@${D}`, fields: ["active"] }]);
  });

  it("refuses a stale hash", () => {
    expect(() => plan([row(1)], [], { dryRun: false, diffHash: "nope" })).toThrow(/previewed/);
  });

  it("is all-or-nothing: bad rows block the commit", () => {
    const rows = [row(1), row(2, { gradeLevel: 13 })];
    const { diff } = plan(rows, []);
    expect(diff.bad).toEqual([{ row: 2, reason: "Grade must be 9, 10, 11 or 12" }]);
    expect(() => plan(rows, [], { dryRun: false, diffHash: diff.hash })).toThrow(/Fix the rows/);
  });

  it("flags wrong domain, duplicate email, duplicate or foreign student id", () => {
    const { diff } = plan(
      [row(1, { email: "x@gmail.com" }), row(2), row(2), row(5, { studentId: "10009" })],
      [rec(9)],
    );
    expect(diff.bad.map((b) => b.row)).toEqual([1, 2, 3, 4]);
    expect(diff.bad[0].reason).toMatch(/must end in/);
    expect(diff.bad[1].reason).toMatch(/more than once/);
    expect(diff.bad[3].reason).toMatch(/already belongs/);
  });

  it("rejects an empty file", () => {
    expect(() => plan([], [])).toThrow(/no students/);
  });
});
