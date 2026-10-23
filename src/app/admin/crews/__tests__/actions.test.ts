import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ session: null as unknown }));
vi.mock("@/lib/auth", () => ({ getSession: async () => auth.session }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn(), unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/data", async () => ({ db: (await import("@/lib/data/mock")).mockDb }));

import { mockDb } from "@/lib/data/mock";
import {
  addCrewMembersAction, createCrewAction, createCrewPracticeAction, removeCrewMembersAction,
} from "../actions";

const STAFF = { isStaff: true, isAdmin: false, email: "advisor@esuhsd.org" };
const ALEX = "atran12@students.esuhsd.org";
const BAILEY = "blee34@students.esuhsd.org";
const practice = {
  title: "Skit practice", location: "Room 803", startTime: "15:30", durationMinutes: 60, hoursValue: 1.5,
};
const schedule = { kind: "dates" as const, dates: ["2027-03-01", "2027-03-03"] };
const sophs = { kind: "class" as const, classYear: 2028, name: "Sophomore skit" };

beforeEach(() => {
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  auth.session = STAFF;
});

describe("role guard", () => {
  it.each([null, { isStaff: false, isAdmin: false, email: ALEX }])("refuses %j before touching data", async (who) => {
    auth.session = who;
    const r = await createCrewAction(sophs);
    expect(r).toMatchObject({ ok: false });
    expect(await mockDb.listCrews()).toEqual([]);
    expect((await addCrewMembersAction({ crewId: "x", emails: [ALEX] })).ok).toBe(false);
    expect((await removeCrewMembersAction({ crewId: "x", emails: [ALEX] })).ok).toBe(false);
    expect((await createCrewPracticeAction({ crewId: "x", template: practice, schedule })).ok).toBe(false);
  });
});

describe("validation", () => {
  it("names the first problem", async () => {
    expect(await createCrewAction({ ...sophs, name: "  " })).toEqual({ ok: false, error: "Give the crew a name." });
    expect(await createCrewAction({ kind: "class", name: "x" })).toEqual({ ok: false, error: "Enter the class year, like 2028." });
    expect(await createCrewAction({ kind: "club", name: "x" })).toEqual({ ok: false, error: "Enter the club name." });
    expect(await mockDb.listCrews()).toEqual([]);
  });
  it("needs at least one email and a spot", async () => {
    const crew = await createCrewAction(sophs);
    if (!crew.ok) throw new Error("setup");
    expect(await addCrewMembersAction({ crewId: crew.data.id, emails: [] })).toEqual({ ok: false, error: "Select at least one student." });
    const r = await createCrewPracticeAction({ crewId: crew.data.id, template: { ...practice, location: " " }, schedule });
    expect(r).toEqual({ ok: false, error: "Where do they meet? Enter the practice spot." });
  });
  it("refuses an off-roster student with the roster message", async () => {
    const crew = await createCrewAction(sophs);
    if (!crew.ok) throw new Error("setup");
    const r = await addCrewMembersAction({ crewId: crew.data.id, emails: ["ghost@students.esuhsd.org"] });
    expect(r).toMatchObject({ ok: false, error: expect.stringMatching(/roster/i) });
  });
});

describe("happy path on the mock backend", () => {
  it("creates a crew, adds and removes members, schedules a recurring practice", async () => {
    const created = await createCrewAction({ ...sophs, location: "Gym" });
    if (!created.ok) throw new Error(created.error);
    const crewId = created.data.id;
    expect(await addCrewMembersAction({ crewId, emails: [ALEX, BAILEY] })).toEqual({ ok: true, data: { added: 2 } });
    expect(await removeCrewMembersAction({ crewId, emails: [BAILEY] })).toEqual({ ok: true, data: { removed: 1 } });
    expect(await mockDb.listCrewMembers(crewId)).toEqual([ALEX]);
    const p = await createCrewPracticeAction({ crewId, template: practice, schedule });
    expect(p).toMatchObject({ ok: true, data: { added: 2 } });
    expect((await mockDb.listCrewPractices(crewId)).map((s) => s.spot)).toEqual(["Room 803", "Room 803"]);
  });
});
