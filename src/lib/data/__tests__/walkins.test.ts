import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { resetMockStore, store } from "../mock/store";
import { supabaseDb, setClientForTests } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";
import { seedMockRoster } from "./seed-roster";

const iso = (ms: number) => new Date(ms).toISOString();

describe("walk-ins and roster search on the mock backend", () => {
  beforeEach(() => resetMockStore());
  const shift = (capacity: number) => mockDb.createOpportunity({
    title: "Rally", description: "d", location: "l", category: "c", startsAt: iso(Date.now() - 600_000), endsAt: iso(Date.now() + 3_600_000),
    capacity, hoursValue: 2, color: "#000", imageUrl: null, status: "open", publishAt: null, createdBy: "t", seriesId: null,
  } as never);
  const rostered = (email: string, first: string, last: string, studentId: string) => {
    seedMockRoster(email, studentId);
    Object.assign(store().roster.get(email)!, { firstName: first, lastName: last });
  };

  it("searchRoster is case-insensitive, needs 3 characters and caps at 10", async () => {
    for (let i = 0; i < 12; i++) rostered(`zed${i}@students.test`, "Zed", `Zork${i}`, `9000${i}`);
    expect(await mockDb.searchRoster("ZE")).toEqual([]);
    expect(await mockDb.searchRoster("  zo ")).toEqual([]);
    const hits = await mockDb.searchRoster("ZORK");
    expect(hits).toHaveLength(10);
    expect(hits[0]).toMatchObject({ email: expect.stringContaining("@students.test"), name: expect.stringMatching(/^Zed Zork/) });
    expect((await mockDb.searchRoster("90003")).map((h) => h.email)).toEqual(["zed3@students.test"]);
  });

  it("creates the signup and marks it attended, hours on the ledger", async () => {
    const o = await shift(2);
    rostered("ann@students.test", "Ann", "Lee", "111");
    const r = await mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "Ann@students.test", actor: "staff@x.test" });
    expect(r).toMatchObject({ created: true, signup: { studentEmail: "ann@students.test", attended: true, slot: "confirmed" } });
    expect(store().hours.filter((h) => h.studentEmail === "ann@students.test")).toHaveLength(1);
  });

  it("only marks an existing signup attended, once", async () => {
    const o = await shift(2);
    rostered("ann@students.test", "Ann", "Lee", "111");
    await mockDb.signUp({ opportunityId: o.id, studentEmail: "ann@students.test" });
    const r = await mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "ann@students.test", actor: "s" });
    await mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "ann@students.test", actor: "s" });
    expect(r.created).toBe(false);
    expect(store().signups.filter((x) => x.studentEmail === "ann@students.test")).toHaveLength(1);
    expect(store().hours.filter((h) => h.studentEmail === "ann@students.test")).toHaveLength(1);
  });

  it("refuses a full event with 'Event is full' and writes nothing", async () => {
    const o = await shift(1);
    rostered("ann@students.test", "Ann", "Lee", "111");
    rostered("bo@students.test", "Bo", "Ray", "222");
    await mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "ann@students.test", actor: "s" });
    await expect(mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "bo@students.test", actor: "s" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, message: "Event is full" });
    expect(store().signups.some((x) => x.studentEmail === "bo@students.test")).toBe(false);
  });

  it("refuses an existing waitlisted signup with 409 and does not mark it attended", async () => {
    const o = await shift(1);
    rostered("ann@students.test", "Ann", "Lee", "111");
    rostered("bo@students.test", "Bo", "Ray", "222");
    await mockDb.signUp({ opportunityId: o.id, studentEmail: "ann@students.test" });
    await mockDb.signUp({ opportunityId: o.id, studentEmail: "bo@students.test" });
    await expect(mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "bo@students.test", actor: "s" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, code: "GZ005", message: "Move them into a confirmed spot first." });
    expect(store().signups.find((x) => x.studentEmail === "bo@students.test")!.attended).not.toBe(true);
    expect(store().hours.some((h) => h.studentEmail === "bo@students.test")).toBe(false);
  });

  it("searchRoster skips inactive roster rows and clamps the limit to 1..10", async () => {
    for (let i = 0; i < 12; i++) rostered(`kay${i}@students.test`, "Kay", `Quill${i}`, `700${i}`);
    store().roster.get("kay0@students.test")!.active = false;
    const hits = await mockDb.searchRoster("quill");
    expect(hits.map((h) => h.email)).not.toContain("kay0@students.test");
    expect(await mockDb.searchRoster("quill", 50)).toHaveLength(10);
    expect(await mockDb.searchRoster("quill", 0)).toHaveLength(1);
  });

  it("refuses a student who is not on the roster", async () => {
    const o = await shift(2);
    await expect(mockDb.addWalkIn({ opportunityId: o.id, studentEmail: "nobody@students.test", actor: "s" }))
      .rejects.toMatchObject({ status: 422 });
  });
});

describe("walk-ins and roster search on the Supabase backend (RPCs only)", () => {
  const fake = createFakeSupabase();
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));
  const sigRow = { id: "s1", opportunity_id: "o1", student_email: "a@x.test", student_name: "Ann", state: "active", attended: null, wants_reminder: false, created_at: "2099-01-01T00:00:00Z", state_changed_by: null, state_reason: null, slot: "confirmed", seq: 1 };
  const rosterRows = [{ email: "a@x.test", student_id: "111", first_name: "Ann", last_name: "Lee", preferred_name: null, grade_level: 10 }];

  it("searchRoster is read-only, ilike over name and ID, limit 10, and skips short terms", async () => {
    fake.respondWith((c) => c.table === "roster" ? { data: rosterRows } : undefined);
    expect(await supabaseDb.searchRoster("an")).toEqual([]);
    expect(fake.calls).toHaveLength(0);
    expect(await supabaseDb.searchRoster("ANN%")).toEqual([{ email: "a@x.test", studentId: "111", name: "Ann Lee", gradeLevel: 10 }]);
    const call = fake.on("roster", "select")[0];
    expect(call.filters).toContainEqual({ method: "limit", args: [10] });
    expect(JSON.stringify(call.filters)).toContain("%ann%");
    expect(fake.calls.every((c) => c.op === "select")).toBe(true);
  });

  it("searchRoster clamps the limit to 1..10 and returns [] for no matches", async () => {
    fake.respondWith((c) => c.table === "roster" ? { data: null } : undefined);
    expect(await supabaseDb.searchRoster("zzz", 50)).toEqual([]);
    expect(await supabaseDb.searchRoster("zzz", 0)).toEqual([]);
    expect(fake.on("roster", "select").map((c) => c.filters.find((f) => f.method === "limit")?.args)).toEqual([[10], [1]]);
  });

  it("new walk-in is one add_walkin_atomic call, no table writes", async () => {
    fake.respondWith((c) => c.table === "add_walkin_atomic" ? { data: { signup: sigRow, slot: "confirmed", position: 1, created: true } } : undefined);
    const r = await supabaseDb.addWalkIn({ opportunityId: "o1", studentEmail: " A@x.test ", actor: "staff@x.test" });
    expect(r).toMatchObject({ created: true, signup: { id: "s1", attended: true, slot: "confirmed" } });
    expect(fake.on("add_walkin_atomic", "rpc")[0].payload).toEqual({ p_opportunity_id: "o1", p_email: "a@x.test", p_actor: "staff@x.test" });
    expect(fake.calls.filter((c) => c.kind === "from")).toEqual([]);
  });

  it("existing signup comes back created:false", async () => {
    fake.respondWith((c) => c.table === "add_walkin_atomic" ? { data: { signup: sigRow, slot: "confirmed", position: 1, created: false } } : undefined);
    expect((await supabaseDb.addWalkIn({ opportunityId: "o1", studentEmail: "a@x.test", actor: "s" })).created).toBe(false);
  });

  it("an existing waitlisted signup is refused with the same GZ005 the mock throws", async () => {
    const message = "Move them into a confirmed spot first.";
    fake.respondWith((c) => c.table === "add_walkin_atomic" ? { error: { code: "GZ005", message } } : undefined);
    await expect(supabaseDb.addWalkIn({ opportunityId: "o1", studentEmail: "a@x.test", actor: "s" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, code: "GZ005", message });
  });

  it("searchRoster only reads active rows and neutralises LIKE wildcards", async () => {
    fake.respondWith((c) => c.table === "roster" ? { data: rosterRows } : undefined);
    expect(await supabaseDb.searchRoster("%%%")).toEqual([]);
    expect(await supabaseDb.searchRoster("a_b,(c)")).toHaveLength(1);
    const calls = fake.on("roster", "select");
    expect(calls).toHaveLength(1);
    expect(calls[0].filters).toContainEqual({ method: "eq", args: ["active", true] });
    expect(JSON.stringify(calls[0].filters)).toContain("%a b  c%");
  });

  it.each([
    ["GZ025", "Event is full", 409],
    ["GZ009", "We can't find you on the roster. See your ASB advisor.", 403],
  ])("maps %s from the RPC to a DataRejection", async (code, message, status) => {
    fake.respondWith((c) => c.table === "add_walkin_atomic" ? { error: { code, message } } : undefined);
    await expect(supabaseDb.addWalkIn({ opportunityId: "o1", studentEmail: "a@x.test", actor: "s" }))
      .rejects.toMatchObject({ name: "DataRejection", status, message, code });
  });
});
