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

  it("supabase adjustHours surfaces the roster rejection from adjust_hours_bulk (GZ009)", async () => {
    fake.respondWith((c) => c.table === "adjust_hours_bulk" ? { error: { code: "GZ009", message: "Some students are not on the roster.", details: "ghost@students.esuhsd.org" } as never } : undefined);
    await expect(supabaseDb.adjustHours({ studentEmail: "ghost@students.esuhsd.org", hours: 1, note: "x", actor: "a" })).rejects.toThrow(/not on the roster: ghost@students\.esuhsd\.org/);
  });

  it("hasRosterRow agrees on both backends", async () => {
    expect(await mockDb.hasRosterRow("Ghost@students.esuhsd.org")).toBe(false);
    fake.respondWith((c) => c.table === "roster" && c.op === "select" ? { data: null } : undefined);
    expect(await supabaseDb.hasRosterRow("ghost@students.esuhsd.org")).toBe(false);
    fake.respondWith((c) => c.table === "roster" && c.op === "select" ? { data: { email: "ghost@students.esuhsd.org" } } : undefined);
    expect(await supabaseDb.hasRosterRow(" Ghost@students.esuhsd.org")).toBe(true);
  });

  it("supabase student message inserts surface the friendly message", async () => {
    fake.respondWith((c) => c.table === "student_messages" && c.op === "insert" ? { error: FK } : undefined);
    await expect(supabaseDb.sendStudentMessage({ studentEmail: "ghost@students.esuhsd.org", body: "hi", author: "a" })).rejects.toThrow(ROSTER_MISSING_MESSAGE);
  });

  it("callRpc maps a roster 23503 to the friendly 422", async () => {
    const { callRpc } = await import("../supabase/rpc");
    const err = await callRpc(Promise.resolve({ data: null, error: FK }), "some_rpc").catch((e: unknown) => e) as Error & { status?: number };
    expect(isDataRejection(err) && err.status).toBe(422);
    expect(err.message).toBe(ROSTER_MISSING_MESSAGE);
    await expect(callRpc(Promise.resolve({ data: null, error: { code: "23503", message: "other_fkey" } }), "some_rpc")).rejects.toThrow("some_rpc failed");
  });

  it("mock writes refuse an email with no roster row", async () => {
    const ghost = "ghost@students.esuhsd.org";
    const rejects = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ name: "DataRejection", message: ROSTER_MISSING_MESSAGE });
    // adjustHours goes through adjust_hours_bulk's GZ009 twin: 403 naming the email, like supabase.
    await expect(mockDb.adjustHours({ studentEmail: ghost, hours: 1, note: "x", actor: "a" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 403, message: `Some students are not on the roster: ${ghost}.` });
    await rejects(mockDb.createHoursRequest({ studentEmail: ghost, studentName: "Ghost", hours: 1, justification: "helped out at the event" }));
    await rejects(mockDb.setStudentGrade({ email: ghost, name: "Ghost", gradeLevel: 10, actor: "a" }));
    await rejects(mockDb.sendStudentMessage({ studentEmail: ghost, body: "hi", author: "a" }));
    const opp = await mockDb.createOpportunity({
      title: "T", description: "d", location: "l", category: "c",
      startsAt: "2031-01-01T10:00:00.000Z", endsAt: "2031-01-01T12:00:00.000Z",
      capacity: 3, hoursValue: 2, color: "#000", imageUrl: null, status: "open",
      publishAt: null, createdBy: "t", seriesId: null,
    } as never);
    await rejects(mockDb.signUp({ opportunityId: opp.id, studentEmail: ghost }));
  });
});
