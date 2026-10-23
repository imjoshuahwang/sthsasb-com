import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as { email: string } | null }));
vi.mock("@/lib/auth", () => ({ getSession: async () => auth.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/data", async () => ({ db: (await import("@/lib/data/mock")).mockDb }));

import { mockDb } from "@/lib/data/mock";
import { checkInCrewPracticeAction } from "../actions";

const ACTOR = "advisor@esuhsd.org";
const ALEX = "atran12@students.esuhsd.org";
const BAILEY = "blee34@students.esuhsd.org";
const template = {
  title: "Skit practice", description: "", location: "Room 803", startTime: "15:30",
  durationMinutes: 60, capacity: 1, hoursValue: 1.5, bonusHours: 0,
};

let opportunityId: string;
beforeEach(async () => {
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  auth.session = { email: ALEX };
  const crew = await mockDb.createCrew({ kind: "class", classYear: 2028, name: "Sophomore skit", actor: ACTOR });
  await mockDb.addCrewMembers({ crewId: crew.id, emails: [ALEX], actor: ACTOR });
  await mockDb.createCrewPractice({
    crewId: crew.id, template, schedule: { kind: "dates", dates: ["2027-03-01"] }, actor: ACTOR,
  });
  opportunityId = (await mockDb.listCrewPractices(crew.id))[0].opportunityId;
});

describe("checkInCrewPracticeAction", () => {
  it("needs a session", async () => {
    auth.session = null;
    expect(await checkInCrewPracticeAction(opportunityId)).toEqual({ ok: false, reason: "unauthenticated" });
  });
  it("checks in a crew member", async () => {
    const r = await checkInCrewPracticeAction(opportunityId);
    expect(r).toMatchObject({ ok: true, signup: { studentEmail: ALEX } });
  });
  it("turns a non-member away with the crew message", async () => {
    auth.session = { email: BAILEY };
    expect(await checkInCrewPracticeAction(opportunityId)).toEqual({
      ok: false, reason: "error", message: "You're not on that crew. Ask your crew lead.",
    });
  });
});
