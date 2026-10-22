import { describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { seedMockRoster } from "./seed-roster";

describe("permanentlyDeleteStudent", () => {
  it("removes the account and every student-owned mock record", async () => {
    const email = `permanent-delete-${Date.now()}@students.sths.org`;
    seedMockRoster(email);
    await mockDb.createAccount({ email, name: "Mistaken Registration", passwordHash: "test", role: "student" });
    await mockDb.setStudentProfile({
      email, name: "Mistaken Registration", gradeLevel: 10, studentId: "12345678", asbPeriod: null,
      officerScope: "none", officerRole: null, actor: "phamma@esuhsd.org",
    });
    await mockDb.sendStudentMessage({
      studentEmail: email, body: "Please see ASB.", author: "phamma@esuhsd.org",
    });
    await mockDb.createHoursRequest({
      studentEmail: email, studentName: "Mistaken Registration", hours: 1,
      justification: "Entered by mistake.", voucherNote: null,
    });

    await mockDb.permanentlyDeleteStudent({ email, actor: "phamma@esuhsd.org" });

    expect(await mockDb.getAccount(email)).toBeNull();
    expect(await mockDb.getStudentProfile(email)).toBeNull();
    expect(await mockDb.listStudentMessages(email)).toEqual([]);
    expect((await mockDb.listHoursRequests()).some((request) => request.studentEmail === email)).toBe(false);
  });
});
