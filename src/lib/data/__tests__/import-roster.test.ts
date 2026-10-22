import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase } from "./fake-supabase";

vi.mock("../seed/roster", () => ({
  SEED_STUDENTS: [
    ["ann@students.example.test", "Ann Lee", "123456"],
    ["bo@students.example.test", "Bo Kim", "7654321"],
    ["cy@students.example.test", "Cy Ng"],
    ["di@students.example.test", "Di Fox", "12ab"],
  ],
  SEED_STAFF: [["teach@example.test", "Tee Cher"]],
  SEED_HOURS: [
    ["ann@students.example.test", "Ann Lee", 2, "Bake sale", "2026-01-02"],
    ["teach@example.test", "Tee Cher", 1, "Chaperone", "2026-01-03"],
  ],
}));

import { supabaseDb, setClientForTests } from "../supabase";

const fake = createFakeSupabase();

describe("supabase importRoster (students without accounts)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("writes roster first, skips staff and unknown-email hours, and lists them", async () => {
    let written = false;
    fake.respondWith((c) => {
      if (c.table === "roster" && c.op === "upsert") { written = true; return undefined; }
      if (c.table === "roster" && c.op === "select") {
        const emails = (c.filters.find((f) => f.method === "in")?.args[1] ?? []) as string[];
        return { data: written ? emails.filter((e) => /^(ann|bo)@/.test(e)).map((email) => ({ email })) : [] };
      }
      if (c.table === "hours_entries") return { data: [{ id: 1 }] };
      return undefined;
    });
    const r = await supabaseDb.importRoster("admin");
    const calls = fake.calls;
    expect(calls.findIndex((c) => c.table === "roster" && c.op === "upsert"))
      .toBeLessThan(calls.findIndex((c) => c.table === "hours_entries"));
    expect(r).toMatchObject({
      studentsImported: 2, studentsSkipped: 0, staffImported: 0, staffSkipped: 1,
      hoursImported: 1, hoursSkippedUnknown: 1, errors: [],
    });
    expect(r.unknownHoursEmails).toEqual(["teach@example.test"]);
  });

  it("writes the roster file's student ID, and reports rows without a valid ID as bad", async () => {
    fake.respondWith((c) => c.table === "roster" && c.op === "select" ? { data: [] } : undefined);
    const r = await supabaseDb.importRoster("admin");
    const upsert = fake.calls.find((c) => c.table === "roster" && c.op === "upsert")!;
    const rows = upsert.payload as { email: string; student_id: string }[];
    expect(rows.map((x) => [x.email, x.student_id])).toEqual([
      ["ann@students.example.test", "123456"], ["bo@students.example.test", "7654321"],
    ]);
    expect(r.studentsImported).toBe(2);
    expect(r.studentsBad.map((b) => b.email)).toEqual(["cy@students.example.test", "di@students.example.test"]);
  });

  it("returns a roster batch error instead of swallowing it", async () => {
    fake.respondWith((c) => c.table === "roster" && c.op === "upsert" ? { error: { message: "boom" } } : undefined);
    const r = await supabaseDb.importRoster("admin");
    expect(r.errors.some((e) => e.includes("roster upsert failed: boom"))).toBe(true);
    expect(r.studentsImported).toBe(0);
  });
});

describe("mock importRoster", () => {
  it("gives a new student the roster file's ID and reports rows without a valid ID as bad", async () => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    const { mockDb } = await import("../mock");
    const { store } = await import("../mock/store");
    const r = await mockDb.importRoster("admin");
    expect(store().roster.get("ann@students.example.test")?.studentId).toBe("123456");
    expect(store().roster.has("cy@students.example.test")).toBe(false);
    expect(store().roster.has("di@students.example.test")).toBe(false);
    expect(r.studentsImported).toBe(2);
    expect(r.studentsBad.map((b) => b.email)).toEqual(["cy@students.example.test", "di@students.example.test"]);
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
  });
});
