import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { supabaseDb, setClientForTests } from "../supabase";
import { ROSTER_MISSING_MESSAGE, isDataRejection, rejectionFromPgError, rosterFkRejection } from "../errors";
import { createFakeSupabase } from "./fake-supabase";

const fake = createFakeSupabase();
const FK = { code: "23503", message: 'insert or update on table "students" violates foreign key constraint "students_email_roster_fkey"' };
const profile = { email: "ghost@students.esuhsd.org", name: "Ghost", gradeLevel: 10 as const, studentId: "12345678", asbPeriod: null, officerScope: "none" as const, officerRole: null, actor: "a" };

describe("roster gate (#245)", () => {
  beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("maps a 23503 on a student-email column to a friendly 422, and leaves other codes alone", () => {
    const r = rosterFkRejection(FK);
    expect(r && isDataRejection(r) && r.status).toBe(422);
    expect(r?.message).toBe(ROSTER_MISSING_MESSAGE);
    expect(rejectionFromPgError(FK)?.message).toBe(ROSTER_MISSING_MESSAGE);
    expect(rosterFkRejection({ code: "23505", message: "duplicate email" })).toBeNull();
  });

  it("supabase profile write surfaces the friendly message, not the raw FK text", async () => {
    fake.respondWith((c) => c.table === "students" && c.op === "upsert" ? { error: FK } : undefined);
    await expect(supabaseDb.setStudentProfile(profile)).rejects.toThrow(ROSTER_MISSING_MESSAGE);
  });

  it("supabase hours insert surfaces the friendly message", async () => {
    fake.respondWith((c) => c.table === "hours_entries" && c.op === "insert" ? { error: FK } : undefined);
    await expect(supabaseDb.adjustHours({ studentEmail: "ghost@students.esuhsd.org", hours: 1, note: "x", actor: "a" })).rejects.toThrow(ROSTER_MISSING_MESSAGE);
  });

  it("hasRosterRow agrees on both backends", async () => {
    expect(await mockDb.hasRosterRow("Ghost@students.esuhsd.org")).toBe(false);
    fake.respondWith((c) => c.table === "roster" && c.op === "select" ? { data: null } : undefined);
    expect(await supabaseDb.hasRosterRow("ghost@students.esuhsd.org")).toBe(false);
    fake.respondWith((c) => c.table === "roster" && c.op === "select" ? { data: { email: "ghost@students.esuhsd.org" } } : undefined);
    expect(await supabaseDb.hasRosterRow(" Ghost@students.esuhsd.org")).toBe(true);
  });
});
