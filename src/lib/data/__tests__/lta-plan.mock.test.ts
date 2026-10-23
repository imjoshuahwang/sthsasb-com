import { beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { LTA_PLAN_ERRORS } from "../core/lta-plan";
import { seedMockRoster } from "./seed-roster";

const advisor = "advisor@esuhsd.org";
const A = "a.student@students.esuhsd.org";
const B = "b.student@students.esuhsd.org";
const C = "c.student@students.esuhsd.org";
const MON = "2026-10-12";
const TUE = "2026-10-13";
const THU = "2026-10-15";
const plan = { activity: "Lawn Jenga", speakers: "Mr. Lee", music: "Playlist on the speaker", games: "Cornhole", space: "Quad", notes: "Need 2 tables" };

const rejects = (p: Promise<unknown>, status: number, message?: string) =>
  expect(p).rejects.toMatchObject(message ? { status, message } : { status });

describe("LTA plan card (mock backend)", () => {
  let t1: string;
  let t2: string;
  beforeEach(async () => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    for (const [e, n] of [[A, "1"], [B, "2"], [C, "3"]] as const) seedMockRoster(e, n.repeat(8));
    t1 = (await mockDb.createTable({ name: "One", actor: advisor })).id;
    t2 = (await mockDb.createTable({ name: "Two", actor: advisor })).id;
    await mockDb.addTableMember({ tableId: t1, studentEmail: A, actor: advisor });
    await mockDb.addTableMember({ tableId: t2, studentEmail: B, actor: advisor });
    await mockDb.setRotaTable({ weekKey: MON, tableId: t1, actor: advisor });
  });

  it("a member saves and edits the plan before the LTA day", async () => {
    const e = await mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: A, plan, today: MON });
    expect(e).toMatchObject({ tableId: t1, weekStart: MON, ltaDate: TUE, plan, recap: null, updatedBy: A, overdue: false });
    const again = await mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: A.toUpperCase(), plan: { ...plan, activity: "Chalk art" }, today: MON });
    expect(again.plan?.activity).toBe("Chalk art");
  });

  it("refuses non-members, unknown tables and a plan after the day", async () => {
    await rejects(mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: B, plan, today: "2026-10-13" }), 403, LTA_PLAN_ERRORS.GZ196.message);
    await rejects(mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: advisor, plan, today: "2026-10-13" }), 403);
    await rejects(mockDb.setLtaPlan({ tableId: "nope", weekStart: MON, actorEmail: A, plan, today: "2026-10-13" }), 404);
    await rejects(mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: " ", plan, today: "2026-10-13" }), 400);
    await rejects(mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: A, plan, today: TUE }), 409, LTA_PLAN_ERRORS.GZ197.message);
  });

  it("trims, caps and requires an activity; the date follows the rota fallback", async () => {
    const base = { tableId: t1, weekStart: MON, actorEmail: A, today: MON };
    await rejects(mockDb.setLtaPlan({ ...base, plan: { ...plan, activity: "  " } }), 400);
    await rejects(mockDb.setLtaPlan({ ...base, plan: { ...plan, activity: "x".repeat(81) } }), 400);
    await rejects(mockDb.setLtaPlan({ ...base, plan: { ...plan, notes: "x".repeat(281) } }), 400);
    await rejects(mockDb.setLtaPlan({ ...base, weekStart: "2026-10-13", plan }), 400);
    await mockDb.setLtaSkipDate({ day: TUE, skip: true, actor: advisor });
    const e = await mockDb.setLtaPlan({ ...base, plan: { activity: "  Tug of war \n" } });
    expect(e.plan).toEqual({ activity: "Tug of war", speakers: "", music: "", games: "", space: "", notes: "" });
    expect(e.ltaDate).toBe(THU);
    await rejects(mockDb.setLtaPlan({ ...base, plan, today: "2026-10-16" }), 409);
  });

  it("recap is for members, from the LTA day on, up to 3 lines, optional", async () => {
    const base = { tableId: t1, weekStart: MON, actorEmail: A };
    await rejects(mockDb.setLtaRecap({ ...base, recap: ["Great turnout"], today: MON }), 409, LTA_PLAN_ERRORS.GZ198.message);
    await rejects(mockDb.setLtaRecap({ ...base, actorEmail: B, recap: ["x"], today: TUE }), 403);
    await rejects(mockDb.setLtaRecap({ ...base, recap: ["a", "b", "c", "d"], today: TUE }), 400);
    await rejects(mockDb.setLtaRecap({ ...base, recap: ["x".repeat(121)], today: TUE }), 400);
    const e = await mockDb.setLtaRecap({ ...base, recap: [" Great turnout ", "", "Out of cones"], today: TUE });
    expect(e.recap).toEqual(["Great turnout", "Out of cones"]);
    expect(e.plan).toBeNull();
    expect((await mockDb.setLtaRecap({ ...base, recap: [], today: "2026-10-20" })).recap).toBeNull();
  });

  it("advisor list: scheduled slots, plan or null, overdue from the day before", async () => {
    const list = (today: string) => mockDb.listLtaPlans({ from: "2026-10-12", to: "2026-10-18", today });
    expect((await list(MON)).map((x) => [x.tableId, x.plan === null, x.overdue])).toEqual([[t1, true, true]]);
    await mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: A, plan, today: MON });
    expect((await list(MON))[0].overdue).toBe(false);
    expect(await mockDb.listLtaPlans({ from: "2026-10-19", to: "2026-10-25", today: "2026-10-15" })).toHaveLength(0);
    expect(await mockDb.listLtaPlans({ from: "2026-10-17", to: "2026-10-18", today: "2026-10-15" })).toEqual([]);
    await rejects(mockDb.listLtaPlans({ from: "2026-10-18", to: "2026-10-12" }), 400);
  });

  it("a member reads their own table's plan; strangers get null; delete table drops plans", async () => {
    await mockDb.setLtaPlan({ tableId: t1, weekStart: MON, actorEmail: A, plan, today: MON });
    expect((await mockDb.getLtaPlan(A, MON, "2026-10-13"))?.plan?.activity).toBe("Lawn Jenga");
    expect(await mockDb.getLtaPlan(B, MON, "2026-10-13")).toBeNull();
    expect(await mockDb.getLtaPlan(C, MON, "2026-10-13")).toBeNull();
    await mockDb.deleteTable({ id: t1, actor: advisor });
    expect(await mockDb.listLtaPlans({ from: MON, to: "2026-10-16", today: "2026-10-13" })).toHaveLength(0);
  });
});
