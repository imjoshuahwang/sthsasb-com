import { describe, expect, it } from "vitest";
import { rankShifts } from "../core/rank-shifts";
import { mockDb } from "../mock";
import { resetMockStore, store } from "../mock/store";

const now = Date.parse("2031-03-01T12:00:00Z");
const shift = (id: string, start: string, hours: number, extra = {}) => ({
  id, title: id, startsAt: `2031-03-02T${start}:00Z`, endsAt: `2031-03-02T${String(Number(start.slice(0, 2)) + 1).padStart(2, "0")}:${start.slice(3)}:00Z`,
  status: "open", publishAt: null, archivedAt: null, eligibleGrades: null, spotsLeft: 1,
  hoursValue: hours, bonusHours: 0, ...extra,
});

describe("best next shift", () => {
  it("ranks six shifts by hours closing a 3h gap, then earliest start", () => {
    const shifts = [shift("short", "13:00", 1), shift("late", "18:00", 4), shift("early", "14:00", 3),
      shift("medium", "15:00", 2), shift("later", "16:00", 3), shift("tiny", "17:00", 0.5)];
    expect(rankShifts({ gradeLevel: 11 }, shifts, [], 3, now).map((s) => s.id))
      .toEqual(["early", "later", "late"]);
  });

  it("excludes overlap, cutoff, full, and wrong grade", () => {
    const shifts = [shift("overlap", "13:00", 4), shift("past", "11:00", 4, { startsAt: "2031-03-01T11:00:00Z" }),
      shift("full", "15:00", 4, { spotsLeft: 0 }), shift("grade", "16:00", 4, { eligibleGrades: [12] }),
      shift("free", "17:00", 2)];
    const mine = [{ id: "different-id", title: "My shift", startsAt: "2031-03-02T13:30:00Z", endsAt: "2031-03-02T14:30:00Z" }];
    expect(rankShifts({ gradeLevel: 11 }, shifts, mine, 3, now).map((s) => s.id)).toEqual(["free"]);
  });

  it("has no recommendation when the target is met", () => {
    expect(rankShifts({ gradeLevel: 11 }, [shift("one", "13:00", 1)], [], 0, now)).toEqual([]);
  });

  it("signs up for the recommended shift through the mock signup seam", async () => {
    resetMockStore();
    const email = "recommendation@students.sths.org";
    store().roster.set(email, { email, studentId: "12345678", firstName: "Test", lastName: "Student",
      preferredName: null, gradeLevel: 11, active: true, source: "manual", importBatch: null });
    await mockDb.createAccount({ email, name: "Test Student", passwordHash: "h", role: "student" });
    const opportunity = await mockDb.createOpportunity({ title: "Recommended", description: "d", location: "l",
      category: "Events", startsAt: "2099-03-02T13:00:00Z", endsAt: "2099-03-02T15:00:00Z",
      capacity: 2, hoursValue: 2, bonusHours: 0, color: "#000", status: "open", createdBy: "staff" });
    const grade = await mockDb.getSignupGrade(email);
    const picks = rankShifts(grade!, await mockDb.listOpportunities(), [], 2, Date.parse("2099-03-01T12:00:00Z"));
    expect(picks[0].id).toBe(opportunity.id);
    await expect(mockDb.signUp({ opportunityId: picks[0].id, studentEmail: email }))
      .resolves.toMatchObject({ opportunityId: opportunity.id, slot: "confirmed" });
  });
});
