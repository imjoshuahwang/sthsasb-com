import { beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { store } from "../mock/store";
import { seedMockRoster } from "./seed-roster";

beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; });

describe("school email proof (#102), mock backend", () => {
  it("matchRoster needs the email AND the student ID to agree", async () => {
    seedMockRoster("kid@students.esuhsd.org");
    await mockDb.setStudentProfile({ email: "kid@students.esuhsd.org", name: "Kid", gradeLevel: 10, studentId: "12345678", asbPeriod: "P1", officerScope: "none", officerRole: null, actor: "admin" });
    expect(await mockDb.matchRoster({ email: "Kid@students.esuhsd.org", studentId: "12345678" })).toBe(true);
    expect(await mockDb.matchRoster({ email: "kid@students.esuhsd.org", studentId: "87654321" })).toBe(false);
    expect(await mockDb.matchRoster({ email: "other@students.esuhsd.org", studentId: "12345678" })).toBe(false);
  });
  it("matchRoster is false for a roster-only person with no ID on file", async () => {
    seedMockRoster("noid@students.esuhsd.org", "55555555");
    await mockDb.setStudentProfile({ email: "noid@students.esuhsd.org", name: "No Id", gradeLevel: 9, studentId: null, asbPeriod: null, officerScope: "none", officerRole: null, actor: "admin" });
    expect(await mockDb.matchRoster({ email: "noid@students.esuhsd.org", studentId: "12345678" })).toBe(false);
  });
  it("rosterIdentity gives the short name, full name and grade for an email and ID that agree (#162)", async () => {
    seedMockRoster("maya@students.esuhsd.org", "12345678");
    const row = store().roster.get("maya@students.esuhsd.org")!;
    Object.assign(row, { firstName: "Maya", lastName: "Torres", gradeLevel: 10 });
    expect(await mockDb.rosterIdentity({ email: "Maya@students.esuhsd.org", studentId: "12345678" }))
      .toEqual({ fullName: "Maya Torres", shortName: "Maya T.", gradeLevel: 10 });
    Object.assign(row, { preferredName: "May" });
    expect((await mockDb.rosterIdentity({ email: "maya@students.esuhsd.org", studentId: "12345678" }))?.shortName).toBe("May T.");
    expect(await mockDb.rosterIdentity({ email: "maya@students.esuhsd.org", studentId: "87654321" })).toBeNull();
    expect(await mockDb.rosterIdentity({ email: "other@students.esuhsd.org", studentId: "12345678" })).toBeNull();
  });
  it("new staff accounts are pending; students and admins are active", async () => {
    const staff = await mockDb.createAccount({ email: "new@esuhsd.org", name: "N", passwordHash: "h", role: "staff" });
    const kid = await mockDb.createAccount({ email: "k@students.esuhsd.org", name: "K", passwordHash: "h", role: "student" });
    const adm = await mockDb.createAccount({ email: "a@example.com", name: "A", passwordHash: "h", role: "admin" });
    expect([staff.status, kid.status, adm.status]).toEqual(["pending", "active", "active"]);
  });
  it("listPendingStaff lists pending staff, and approving removes them", async () => {
    await mockDb.createAccount({ email: "new@esuhsd.org", name: "N", passwordHash: "h", role: "staff" });
    expect((await mockDb.listPendingStaff()).map((a) => a.email)).toEqual(["new@esuhsd.org"]);
    await mockDb.setAccountStatus({ email: "new@esuhsd.org", status: "active", actor: "admin" });
    expect(await mockDb.listPendingStaff()).toEqual([]);
    expect((await mockDb.getAccount("new@esuhsd.org"))?.status).toBe("active");
  });
  it("seeded staff accounts already in use stay active (grandfathered)", async () => {
    expect((await mockDb.getAccount("advisor@esuhsd.org"))?.status).toBe("active");
  });
});
