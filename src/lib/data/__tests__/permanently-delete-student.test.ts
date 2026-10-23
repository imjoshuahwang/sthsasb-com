import { describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { pushNotification } from "../mock/notifications";
import { store } from "../mock/store";
import { seedMockRoster } from "./seed-roster";
import { REQUIRED_ADMIN_EMAILS } from "@/lib/students";
const ADMIN = REQUIRED_ADMIN_EMAILS[0];

describe("permanentlyDeleteStudent", () => {
  it("removes the account and every student-owned mock record", async () => {
    const email = `permanent-delete-${Date.now()}@students.sths.org`;
    seedMockRoster(email);
    await mockDb.createAccount({ email, name: "Mistaken Registration", passwordHash: "test", role: "student" });
    await mockDb.setStudentProfile({
      email, name: "Mistaken Registration", gradeLevel: 10, studentId: "12345678", asbPeriod: null,
      officerScope: "none", officerRole: null, actor: ADMIN,
    });
    await mockDb.sendStudentMessage({
      studentEmail: email, body: "Please see ASB.", author: ADMIN,
    });
    await mockDb.createHoursRequest({
      studentEmail: email, studentName: "Mistaken Registration", hours: 1,
      justification: "Entered by mistake.", voucherNote: null,
    });

    pushNotification(store(), email, "hours_approved", "1h approved.");
    expect(await mockDb.listNotifications(email)).toHaveLength(1);

    await mockDb.permanentlyDeleteStudent({ email, actor: ADMIN });

    expect(await mockDb.listNotifications(email)).toEqual([]);
    expect(store().notifications.some((n) => n.studentEmail === email)).toBe(false);
    expect(await mockDb.getAccount(email)).toBeNull();
    expect(await mockDb.getStudentProfile(email)).toBeNull();
    expect(await mockDb.listStudentMessages(email)).toEqual([]);
    expect((await mockDb.listHoursRequests()).some((request) => request.studentEmail === email)).toBe(false);
  });
});
