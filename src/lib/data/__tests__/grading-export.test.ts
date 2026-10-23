import { beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { resetMockStore } from "../mock/store";
import { toCsv, withBom } from "@/components/admin/csv";

beforeEach(() => resetMockStore());

describe("grading day export", () => {
  it("agrees with student home and the leaderboard for a period containing all earned entries", async () => {
    const s = resetMockStore();
    const person = [...s.roster.values()][0];
    s.hours = s.hours.filter((h) => h.studentEmail !== person.email);
    s.hours.push({ id: "comparison", studentEmail: person.email, studentName: person.firstName, hours: 3.25,
      source: "admin_manual", createdBy: "staff", createdAt: new Date(Date.now() - 86_400_000).toISOString() });
    s.settings.set("grading_periods", [{ name: "All", closes_on: "2099-12-31", target_hours: 5 }]);
    const rows = await mockDb.exportPeriodGrades({ periodName: "All", includeInactive: false, actor: "advisor@esuhsd.org" });
    const hours = rows.find((r) => r.email === person.email)?.hours;
    expect(hours).toBe(3.25);
    expect(hours).toBe(await mockDb.getStudentTotal(person.email));
    expect(hours).toBe((await mockDb.listStudents()).find((s) => s.email === person.email)?.totalHours);
  });

  it("uses earned period hours, grades, active roster, and records the download", async () => {
    const s = resetMockStore();
    s.settings.set("grading_periods", [
      { name: "S1", closes_on: "2026-12-18", target_hours: 5 },
      { name: "S2", closes_on: "2027-06-03", target_hours: 10 },
    ]);
    s.settings.set("grade_bands", [{ min_hours: 0, letter: "F" }, { min_hours: 5, letter: "A" }]);
    const active = [...s.roster.values()][0];
    active.firstName = 'Zoë, "Z"';
    active.lastName = "Test";
    const inactive = [...s.roster.values()][1];
    inactive.active = false;
    s.hours.push(
      { id: "before", studentEmail: active.email, studentName: active.firstName, hours: 50, source: "admin_manual", createdBy: "staff", createdAt: "2026-12-18T20:00:00Z" },
      { id: "earned", studentEmail: active.email, studentName: active.firstName, hours: 5, source: "admin_manual", createdBy: "staff", createdAt: "2027-01-05T20:00:00Z" },
      { id: "void", studentEmail: active.email, studentName: active.firstName, hours: 99, source: "admin_manual", createdBy: "staff", createdAt: "2027-01-06T20:00:00Z", voidedAt: "2027-01-07T00:00:00Z" },
    );
    const rows = await mockDb.exportPeriodGrades({ periodName: "S2", includeInactive: false, actor: "advisor@esuhsd.org", now: new Date("2027-01-10T00:00:00Z") });
    expect(rows.find((r) => r.email === active.email)).toEqual({ "student name": 'Zoë, "Z" Test', email: active.email, grade_level: active.gradeLevel ?? "", period: "S2", hours: 5, "grade letter": "A", "target met": "N" });
    expect(rows.some((r) => r.email === inactive.email)).toBe(false);
    const csv = withBom(toCsv(rows));
    expect(csv).toContain('"Zoë, ""Z"" Test"');
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect((await mockDb.listAudit()).find((a) => a.action === "grades.export")).toMatchObject({ actor: "advisor@esuhsd.org", entityId: "S2", detail: `${rows.length} rows; inactive excluded` });
    const all = await mockDb.exportPeriodGrades({ periodName: "S2", includeInactive: true, actor: "advisor@esuhsd.org", now: new Date("2027-01-10T00:00:00Z") });
    expect(all.some((r) => r.email === inactive.email)).toBe(true);
    await expect(mockDb.exportPeriodGrades({ periodName: "bad", includeInactive: false, actor: "advisor@esuhsd.org" })).rejects.toThrow();
  });
});
