import { beforeEach, describe, expect, it, vi } from "vitest";
import { mockDb } from "../mock";
import { rosterOnWrite } from "./seed-roster";

vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-01T12:00:00Z") });

const ACTOR = "phamm@esuhsd.org";
const template = { title: "Shift", description: "d", location: "Room 803", startTime: "15:00", durationMinutes: 120, capacity: 4, hoursValue: 2, bonusHours: 0 };
const db = rosterOnWrite({ ...mockDb });

// Same refusal as supabase: capacity never drops below the confirmed count (GZ006).
describe("mock: lowering capacity below confirmed is a GZ006 DataRejection", () => {
  beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; });

  async function seeded() {
    const plan = await db.createEventPlan({
      event: { name: "E", welcomeMessage: "", category: "", defaultLocation: "Gym", color: "#111", createdBy: ACTOR },
      series: { template, schedule: { kind: "dates", dates: ["2026-10-06"] } },
      status: "open", actor: ACTOR,
    });
    const shift = plan.shifts[0];
    for (const n of [1, 2]) {
      const email = `w250s${n}@students.esuhsd.org`;
      await db.createAccount({ email, name: `Student ${n}`, passwordHash: "h", role: "student" });
      await db.signUp({ opportunityId: shift.id, studentEmail: email });
    }
    return { plan, shift };
  }

  it("updateOpportunity", async () => {
    const { shift } = await seeded();
    await expect(db.updateOpportunity(shift.id, { capacity: 1 }, ACTOR))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, message: /Remove someone/ });
  });

  it("updateSeries at occurrence scope, and the shift stays attached", async () => {
    const { shift } = await seeded();
    await expect(db.updateSeries({
      seriesId: shift.seriesId!, opportunityId: shift.id, scope: "occurrence", template: { capacity: 1 }, actor: ACTOR,
    })).rejects.toMatchObject({ name: "DataRejection", status: 409, message: /Remove someone/ });
    expect((await db.getOpportunity(shift.id))?.seriesId).toBe(shift.seriesId);
  });
});
