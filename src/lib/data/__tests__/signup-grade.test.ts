import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { resetMockStore, store } from "../mock/store";
import { setClientForTests, supabaseDb } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";

const email = "student@students.sths.org";

describe("getSignupGrade", () => {
  beforeEach(() => resetMockStore());

  it("mock returns an active roster grade and null for inactive or missing rows", async () => {
    store().roster.set(email, { email, studentId: "12345678", firstName: "Test", lastName: "Student",
      preferredName: null, gradeLevel: 11, active: true, source: "manual", importBatch: null });
    expect(await mockDb.getSignupGrade(` ${email.toUpperCase()} `)).toEqual({ gradeLevel: 11 });
    store().roster.get(email)!.active = false;
    expect(await mockDb.getSignupGrade(email)).toBeNull();
    store().roster.delete(email);
    expect(await mockDb.getSignupGrade(email)).toBeNull();
  });
});

describe("supabase getSignupGrade", () => {
  const fake = createFakeSupabase();
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("returns an active roster grade and null for inactive or missing rows", async () => {
    const roster = new Map([[email, { grade_level: 11, active: true }]]);
    fake.respondWith((call) => {
      if (call.table !== "roster" || call.op !== "select") return undefined;
      const address = call.filters.find((f) => f.method === "eq" && f.args[0] === "email")?.args[1] as string;
      const row = roster.get(address);
      return { data: row?.active ? { grade_level: row.grade_level } : null };
    });

    expect(await supabaseDb.getSignupGrade(` ${email.toUpperCase()} `)).toEqual({ gradeLevel: 11 });
    roster.get(email)!.active = false;
    expect(await supabaseDb.getSignupGrade(email)).toBeNull();
    roster.delete(email);
    expect(await supabaseDb.getSignupGrade(email)).toBeNull();
    for (const call of fake.on("roster", "select")) {
      expect(call.filters).toContainEqual({ method: "eq", args: ["active", true] });
      expect(call.filters).toContainEqual({ method: "eq", args: ["email", email] });
    }
  });
});
