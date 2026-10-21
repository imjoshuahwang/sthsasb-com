import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { supabaseDb, setClientForTests } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";

const fake = createFakeSupabase();
const filter = (call: { filters: { method: string; args: unknown[] }[] }, method: string) =>
  call.filters.filter((f) => f.method === method).map((f) => f.args);

describe("supabase backend writes issue the right queries (recording fake)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("bumpSessionGeneration reads the generation then updates accounts.session_generation + 1", async () => {
    fake.respondWith((c) => c.table === "accounts" && c.op === "select" ? { data: { session_generation: 4 } } : undefined);
    await supabaseDb.bumpSessionGeneration("  Ann@Example.Test ");
    const [update] = fake.on("accounts", "update");
    expect(update.payload).toMatchObject({ session_generation: 5 });
    expect(filter(update, "eq")).toEqual([["email", "ann@example.test"]]);
  });

  it("bumpSessionGeneration on an unknown email issues no update", async () => {
    await supabaseDb.bumpSessionGeneration("ghost@example.test");
    expect(fake.on("accounts", "update")).toHaveLength(0);
  });

  it("setAccountPassword updates hash + generation and writes an audit row", async () => {
    fake.respondWith((c) => c.table === "accounts" && c.op === "select" ? { data: { name: "Ann", session_generation: 1 } } : undefined);
    await supabaseDb.setAccountPassword({ email: "ann@example.test", passwordHash: "newhash", actor: "admin" });
    expect(fake.on("accounts", "update")[0].payload).toMatchObject({ password_hash: "newhash", session_generation: 2 });
    expect(fake.on("audit_log", "insert")[0].payload).toMatchObject({ actor: "admin", action: "account.password_reset" });
  });

  it("setAccountPassword for an unknown account rejects without writing", async () => {
    await expect(supabaseDb.setAccountPassword({ email: "x@example.test", passwordHash: "h", actor: "a" })).rejects.toThrow();
    expect(fake.on("accounts", "update")).toHaveLength(0);
  });

  it("sendStudentMessage inserts a normalized row into student_messages", async () => {
    fake.respondWith((c) => c.table === "student_messages" && c.op === "insert"
      ? { data: { id: "m1", student_email: "ann@example.test", body: "hi", author: "admin", created_at: new Date().toISOString(), signup_id: null } }
      : undefined);
    await supabaseDb.sendStudentMessage({ studentEmail: "Ann@Example.Test", body: "  hi ", author: "admin" });
    expect(fake.on("student_messages", "insert")[0].payload).toEqual({
      student_email: "ann@example.test", body: "hi", author: "admin", signup_id: null,
    });
  });

  it("sendMessage inserts into asb_messages and surfaces a database error", async () => {
    fake.respondWith((c) => c.table === "asb_messages" ? { error: { message: "boom" } } : undefined);
    await expect(supabaseDb.sendMessage({ channel: "rallies", body: "b", author: "admin" })).rejects.toThrow(/boom/);
    expect(fake.on("asb_messages", "insert")[0].payload).toEqual({ channel: "rallies", body: "b", author: "admin" });
    expect(fake.on("audit_log")).toHaveLength(0);
  });

  it("deleteAnnouncement deletes by id and rejects (no audit) when nothing matched", async () => {
    await expect(supabaseDb.deleteAnnouncement("a1", "admin")).rejects.toThrow();
    const [del] = fake.on("announcements", "delete");
    expect(filter(del, "eq")).toEqual([["id", "a1"]]);
    expect(fake.on("audit_log")).toHaveLength(0);
  });
});

describe("supabase backend rejects ids the mock treats as not-found (no network)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("resolveTriageCard with a non-uuid hoursreq/att/staff id reports ok:false without querying", async () => {
    for (const cardId of ["hoursreq:nope", "att:nope", "staff:nope"]) {
      const r = await supabaseDb.resolveTriageCard({ cardId, decision: "yes", actor: "admin" });
      expect(r.ok).toBe(false);
    }
    expect(fake.on("hours_requests", "select")).toHaveLength(0);
    expect(fake.on("signups", "select")).toHaveLength(0);
    expect(fake.on("opportunities", "select")).toHaveLength(0);
  });

  it("undoTriageDecision / undoTriageFrom with a non-uuid history id report ok:false without querying", async () => {
    expect((await supabaseDb.undoTriageDecision({ historyId: "nope", actor: "admin" })).ok).toBe(false);
    expect((await supabaseDb.undoTriageFrom({ historyId: "nope", actor: "admin" })).ok).toBe(false);
    expect(fake.on("triage_history", "select")).toHaveLength(0);
  });

  it("updateSeries rejects a schedule at occurrence scope, like the mock", async () => {
    await expect(supabaseDb.updateSeries({
      seriesId: "s", opportunityId: "o", scope: "occurrence",
      schedule: { kind: "dates", dates: ["2099-03-02"] }, actor: "admin",
    })).rejects.toThrow(/schedule change/);
  });
});
