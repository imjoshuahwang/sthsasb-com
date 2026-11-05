import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { supabaseDb, setClientForTests } from "../supabase";
import { GZ_ERRORS } from "../core";
import { rankShifts } from "../core/rank-shifts";
import { createFakeSupabase } from "./fake-supabase";

const fake = createFakeSupabase();
const rpcs = (name: string) => fake.on(name, "rpc");
const row = { id: "s1", opportunity_id: "o1", student_email: "a@x.test", student_name: "Ann", state: "active", attended: null, wants_reminder: false, created_at: "2099-01-01T00:00:00Z", state_changed_by: null, state_reason: null };

describe("signups go through the Postgres RPCs", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("signUp calls signup_atomic and resolves slot + position from its result", async () => {
    fake.respondWith((c) => c.table === "signup_atomic" ? { data: { signup: row, slot: "waitlist", position: 2 } } : undefined);
    const r = await supabaseDb.signUp({ opportunityId: "o1", studentEmail: "a@x.test", requestId: "r1" });
    expect(rpcs("signup_atomic")[0].payload).toMatchObject({
      p_opportunity_id: "o1", p_email: "a@x.test", p_wants_reminder: false, p_request_id: "r1", p_actor: "a@x.test",
    });
    expect(r).toMatchObject({ id: "s1", slot: "waitlist", position: 2, studentName: "Ann" });
  });

  it("sends a recommended shift through signup_atomic", async () => {
    fake.respondWith((c) => c.table === "signup_atomic" ? { data: { signup: row, slot: "confirmed", position: 1 } } : undefined);
    const [best] = rankShifts({ gradeLevel: 11 }, [{ id: "o1", title: "Rally", startsAt: "2099-03-02T13:00:00Z",
      endsAt: "2099-03-02T15:00:00Z", status: "open", spotsLeft: 1, hoursValue: 2, bonusHours: 0 }],
    [], 2, Date.parse("2099-03-01T12:00:00Z"));
    await supabaseDb.signUp({ opportunityId: best.id, studentEmail: "a@x.test" });
    expect(rpcs("signup_atomic")[0].payload).toMatchObject({ p_opportunity_id: "o1", p_email: "a@x.test" });
  });

  it("maps GZ errors to the shared catalog (status and warm copy)", async () => {
    fake.respondWith((c) => c.table === "signup_atomic" ? { error: { code: "GZ003", message: "You're already signed up for Rally at that time." } } : undefined);
    await expect(supabaseDb.signUp({ opportunityId: "o1", studentEmail: "a@x.test" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, message: "You're already signed up for Rally at that time." });
  });

  describe("permission slip gate (#178) ahead of signup_atomic", () => {
    const oppRow = { id: "o1", event_id: "e1", title: "Rally", hours_value: 2 };
    // A slip-required event; the roster's slip year is the current one or absent.
    const arrange = (slipYear: string | null) => fake.respondWith((c) => {
      if (c.table === "opportunities") return { data: oppRow };
      if (c.table === "opportunity_events") return { data: { requires_slip: true } };
      if (c.table === "app_settings") return { data: { value: "2099-00" } };
      if (c.table === "roster") return { data: { slip_school_year: slipYear } };
      if (c.table === "signup_atomic") return { data: { signup: row, slot: "confirmed", position: 1 } };
      return undefined;
    });

    it("refuses 409 GZ012 and never calls signup_atomic when the event needs a slip and none is on file", async () => {
      arrange(null);
      const e = await supabaseDb.signUp({ opportunityId: "o1", studentEmail: "a@x.test" }).then(() => null, (x) => x);
      expect(e).toMatchObject({ name: "DataRejection", status: 409, code: "GZ012" });
      expect(rpcs("signup_atomic")).toHaveLength(0);
      // The gate looked up the opportunity's event, so the `if (gateRow)` branch ran.
      expect(fake.on("opportunity_events", "select")[0].filters).toContainEqual({ method: "eq", args: ["id", "e1"] });
    });

    it("calls signup_atomic when the event needs a slip and one is on file for the current year", async () => {
      arrange("2099-00");
      const r = await supabaseDb.signUp({ opportunityId: "o1", studentEmail: "a@x.test" });
      expect(rpcs("signup_atomic")).toHaveLength(1);
      expect(r).toMatchObject({ id: "s1", slot: "confirmed" });
    });
  });

  it("cancelSignup calls cancel_signup with the staff flag and message", async () => {
    fake.respondWith((c) => c.table === "cancel_signup" ? { data: { ok: true } } : undefined);
    await supabaseDb.cancelSignup({ signupId: "s1", actor: "t@x.test", asAdmin: true, reason: "dup", studentMessage: "hi" });
    expect(rpcs("cancel_signup")[0].payload).toEqual({
      p_signup_id: "s1", p_actor: "t@x.test", p_as_staff: true, p_reason: "dup", p_student_message: "hi",
    });
  });

  it("cancelSignup maps cancel_signup's GZ004 to the mock's refusal (409, code, warm copy)", async () => {
    fake.respondWith((c) => c.table === "cancel_signup"
      ? { error: { code: "GZ004", message: "This shift already started. Ask your ASB advisor to change it." } } : undefined);
    const e = await supabaseDb.cancelSignup({ signupId: "s1", actor: "a@x.test" }).then(() => null, (x) => x);
    expect(e).toMatchObject({ name: "DataRejection", status: 409, code: "GZ004", message: GZ_ERRORS.GZ004.message() });
    // The RPC owns the rule: nothing else was written.
    expect(fake.calls.filter((c) => c.kind === "from" && c.op !== "select")).toHaveLength(0);
  });

  it("cancelSignup on a vanished signup throws the mock's 404 text", async () => {
    fake.respondWith((c) => c.table === "cancel_signup" ? { error: { code: "P0002", message: "That signup is gone." } } : undefined);
    await expect(supabaseDb.cancelSignup({ signupId: "s1", actor: "a@x.test" }))
      .rejects.toMatchObject({ name: "NotFoundError", status: 404, message: "signup s1 not found" });
  });

  it("signUp maps a roster FK from signup_atomic to the friendly 422 (callRpc, not a local unwrap)", async () => {
    fake.respondWith((c) => c.table === "signup_atomic" ? { error: { code: "23503", message: 'violates foreign key constraint "signups_student_email_roster_fkey"' } } : undefined);
    await expect(supabaseDb.signUp({ opportunityId: "o1", studentEmail: "a@x.test" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 422 });
  });

  it("no signups write remains in the supabase signups module", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("../supabase/signups.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/from\("signups"\)\s*\.(insert|update|upsert|delete)/);
    expect(src).not.toMatch(/function unwrap/);
  });

  it("setAttendance calls set_attendance_bulk with one mark; false is absent, null clears", async () => {
    fake.respondWith((c) => c.table === "set_attendance_bulk" ? { data: { ok: true } } : c.table === "signups" ? { data: { opportunity_id: "o1" } } : undefined);
    await supabaseDb.setAttendance({ signupId: "s1", attended: false, actor: "t@x.test" });
    await supabaseDb.setAttendance({ signupId: "s1", attended: null, actor: "t@x.test" });
    expect(rpcs("set_attendance_bulk")[0].payload).toMatchObject({
      p_opportunity_id: "o1", p_marks: [{ signup_id: "s1", attended: false }], p_actor: "t@x.test",
    });
    expect(rpcs("set_attendance_bulk")[1].payload).toMatchObject({ p_marks: [{ signup_id: "s1", attended: null }] });
  });
});
