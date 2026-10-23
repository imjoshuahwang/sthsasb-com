import { beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { LTA_OVERDUE_AFTER_WEEKDAY, ltaOverdue, summarizeTables, TABLE_ERRORS } from "../core/tables";
import { changeRosterEmail, deleteRosterRow } from "../mock/helpers";
import { store } from "../mock/store";
import { seedMockRoster } from "./seed-roster";

const actor = "advisor@esuhsd.org";
const A = "a.student@students.esuhsd.org";
const B = "b.student@students.esuhsd.org";
const MON = "2026-10-12";
const MON2 = "2026-10-19";

const rejects = (p: Promise<unknown>, code: keyof typeof TABLE_ERRORS) =>
  expect(p).rejects.toMatchObject({ status: TABLE_ERRORS[code].status, message: TABLE_ERRORS[code].message });

describe("tables mock backend", () => {
  beforeEach(() => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    seedMockRoster(A, "11111111");
    seedMockRoster(B, "22222222");
  });

  it("creates, renames and rejects duplicate names case-insensitively", async () => {
    const t = await mockDb.createTable({ name: "  Table One ", actor });
    expect(t.name).toBe("Table One");
    expect(t.members).toEqual([]);
    await rejects(mockDb.createTable({ name: "table one", actor }), "GZ192");
    const t2 = await mockDb.createTable({ name: "Table Two", actor });
    await rejects(mockDb.renameTable({ id: t2.id, name: "TABLE ONE", actor }), "GZ192");
    expect((await mockDb.renameTable({ id: t.id, name: "TABLE one", actor })).name).toBe("TABLE one");
    await rejects(mockDb.renameTable({ id: "nope", name: "X", actor }), "GZ191");
    await expect(mockDb.createTable({ name: "  ", actor })).rejects.toMatchObject({ status: 400 });
    await rejects(mockDb.createTable({ name: "Ok", actor: " " }), "GZ190");
    expect((await mockDb.listTables()).map((x) => x.name)).toEqual(["TABLE one", "Table Two"]);
  });

  it("adds and removes members: one table per student, roster only", async () => {
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    const withA = await mockDb.addTableMember({ tableId: t1.id, studentEmail: A.toUpperCase(), actor });
    expect(withA.members).toEqual([{ email: A, name: "Test Student" }]);
    await rejects(mockDb.addTableMember({ tableId: t2.id, studentEmail: A, actor }), "GZ193");
    await rejects(mockDb.addTableMember({ tableId: t1.id, studentEmail: "ghost@students.esuhsd.org", actor }), "GZ194");
    await rejects(mockDb.addTableMember({ tableId: "nope", studentEmail: B, actor }), "GZ191");
    expect((await mockDb.removeTableMember({ tableId: t1.id, studentEmail: A, actor })).members).toEqual([]);
    expect((await mockDb.addTableMember({ tableId: t2.id, studentEmail: A, actor })).members).toHaveLength(1);
  });

  it("deleting a table drops its members and records", async () => {
    const t = await mockDb.createTable({ name: "Gone", actor });
    await mockDb.addTableMember({ tableId: t.id, studentEmail: A, actor });
    await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON, done: true, actor });
    await mockDb.deleteTable({ id: t.id, actor });
    expect(await mockDb.listTables()).toEqual([]);
    expect(await mockDb.listLtaRecords(MON, MON)).toEqual([]);
    expect(await mockDb.getMyTable(A, MON)).toBeNull();
    await rejects(mockDb.deleteTable({ id: t.id, actor }), "GZ191");
  });

  it("setLtaStatus is idempotent and keeps the original marker", async () => {
    const t = await mockDb.createTable({ name: "One", actor });
    const first = await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON, done: true, actor });
    expect(first).toMatchObject({ tableId: t.id, weekStart: MON, markedBy: actor });
    const again = await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON, done: true, actor: "other@esuhsd.org" });
    expect(again).toEqual(first);
    expect(await mockDb.listLtaRecords(MON, MON)).toEqual([first]);
    expect(await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON, done: false, actor })).toBeNull();
    expect(await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON, done: false, actor })).toBeNull();
    expect(await mockDb.listLtaRecords(MON, MON)).toEqual([]);
    await expect(mockDb.setLtaStatus({ tableId: t.id, weekKey: "2026-10-13", done: true, actor })).rejects.toMatchObject({ status: 400 });
    await rejects(mockDb.setLtaStatus({ tableId: "nope", weekKey: MON, done: true, actor }), "GZ191");
  });

  it("getMyTable returns only the caller's table with names, never emails", async () => {
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    await mockDb.addTableMember({ tableId: t1.id, studentEmail: A, actor });
    await mockDb.addTableMember({ tableId: t2.id, studentEmail: B, actor });
    expect(await mockDb.getMyTable("nobody@students.esuhsd.org", MON)).toBeNull();
    expect(await mockDb.getMyTable(A, MON)).toEqual({ id: t1.id, name: "One", memberNames: ["Test Student"], doneThisWeek: false });
    await mockDb.setLtaStatus({ tableId: t1.id, weekKey: MON, done: true, actor });
    expect((await mockDb.getMyTable(A.toUpperCase(), MON))?.doneThisWeek).toBe(true);
    expect((await mockDb.getMyTable(A, MON2))?.doneThisWeek).toBe(false);
    expect((await mockDb.getMyTable(B, MON))?.doneThisWeek).toBe(false);
    expect(JSON.stringify(await mockDb.getMyTable(A, MON))).not.toContain("@");
  });

  it("listLtaRecords filters by inclusive week range, oldest first, and summaries agree", async () => {
    const t = await mockDb.createTable({ name: "One", actor });
    const u = await mockDb.createTable({ name: "Two", actor });
    await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON2, done: true, actor });
    await mockDb.setLtaStatus({ tableId: t.id, weekKey: MON, done: true, actor });
    expect((await mockDb.listLtaRecords(MON, MON2)).map((r) => r.weekStart)).toEqual([MON, MON2]);
    expect((await mockDb.listLtaRecords(MON2, MON2)).map((r) => r.weekStart)).toEqual([MON2]);
    const tables = await mockDb.listTables();
    const records = await mockDb.listLtaRecords(MON, MON2);
    const expected = summarizeTables(tables, records, "2026-10-21");
    expect(await mockDb.listTableSummaries("2026-10-21")).toEqual(expected);
    expect(expected.find((s) => s.tableId === t.id)).toMatchObject({ lastLta: MON2, doneThisTerm: 2, overdue: false });
    expect(expected.find((s) => s.tableId === u.id)).toMatchObject({ lastLta: null, overdue: false });
  });

  it("LTA is neutral Monday through Friday of its week and Overdue from Saturday", () => {
    expect(LTA_OVERDUE_AFTER_WEEKDAY).toBe(5);
    expect(ltaOverdue(MON, "2026-10-12")).toBe(false); // Monday
    expect(ltaOverdue(MON, "2026-10-16")).toBe(false); // Friday, still open
    expect(ltaOverdue(MON, "2026-10-17")).toBe(true); // Saturday
    expect(ltaOverdue(MON, "2026-10-18")).toBe(true); // Sunday
    expect(ltaOverdue(MON, MON2)).toBe(true); // a past week
    expect(ltaOverdue(MON2, MON)).toBe(false); // a future week
  });

  it("summaries mark an undone table overdue only after the Friday cutoff", () => {
    const tables = [{ id: "t" }, { id: "u" }];
    const records = [{ tableId: "t", weekStart: MON2 }];
    const at = (today: string) => summarizeTables(tables, records, today).map((s) => s.overdue);
    expect(at("2026-10-23")).toEqual([false, false]); // Friday
    expect(at("2026-10-24")).toEqual([false, true]); // Saturday
  });

  it("roster email change and delete cascade to table membership (0044 FK)", async () => {
    const C = "c.student@students.esuhsd.org";
    const D = "d.student@students.esuhsd.org";
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    for (const e of [A, B]) await mockDb.addTableMember({ tableId: t1.id, studentEmail: e, actor });
    seedMockRoster(C, "33333333");
    await mockDb.addTableMember({ tableId: t2.id, studentEmail: C, actor });

    // ON UPDATE CASCADE: membership follows the new email, same table.
    changeRosterEmail(store(), A, D);
    expect(store().roster.has(A)).toBe(false);
    expect(store().roster.get(D)?.email).toBe(D);
    expect((await mockDb.getMyTable(D, MON))?.id).toBe(t1.id);
    expect(await mockDb.getMyTable(A, MON)).toBeNull();
    expect((await mockDb.listTables()).find((t) => t.id === t1.id)?.members.map((m) => m.email).sort()).toEqual([B, D]);

    // ON DELETE CASCADE: the membership row goes; others are untouched.
    deleteRosterRow(store(), B);
    expect(store().tableMembers.map((m) => m.email).sort()).toEqual([C, D]);
    expect(await mockDb.getMyTable(B, MON)).toBeNull();

    // Deleting a roster row with no membership is a no-op for tables.
    deleteRosterRow(store(), "nobody@students.esuhsd.org");
    expect(store().tableMembers).toHaveLength(2);
  });

  it("permanently deleting a student drops their table membership", async () => {
    const t = await mockDb.createTable({ name: "One", actor });
    await mockDb.createAccount({ email: A, name: "Test Student", passwordHash: "x", role: "student" });
    await mockDb.addTableMember({ tableId: t.id, studentEmail: A, actor });
    await mockDb.permanentlyDeleteStudent({ email: A, actor });
    expect(store().tableMembers).toEqual([]);
    expect((await mockDb.listTables())[0].members).toEqual([]);
  });
});
