import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { supabaseDb, setClientForTests } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";

const fake = createFakeSupabase();
const filter = (call: { filters: { method: string; args: unknown[] }[] }, method: string) =>
  call.filters.filter((f) => f.method === method).map((f) => f.args);

describe("supabase backend writes issue the right queries (recording fake)", () => {
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("signUp returns the bound phone from the RPC signup row", async () => {
    fake.respondWith((c) => c.kind === "rpc" && c.table === "signup_atomic" ? { data: {
      signup: {
        id: "su1", opportunity_id: "opp1", student_email: "sam@example.test", student_name: "Sam",
        state: "active", attended: true, created_at: "2026-01-01T00:00:00Z",
        state_changed_by: null, state_reason: null, checkin_device: "phone-1",
      }, slot: "confirmed", position: 1,
    } } : undefined);
    const signup = await supabaseDb.signUp({ opportunityId: "opp1", studentEmail: "sam@example.test" });
    expect(signup.checkinDevice).toBe("phone-1");
  });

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

  it("issueCalendarToken calls issue_calendar_token with a bytea hash and never a raw token", async () => {
    fake.respondWith((c) => c.kind === "rpc" ? { data: "2099-01-01T00:00:00+00:00" } : undefined);
    const out = await supabaseDb.issueCalendarToken({ email: " Ann@Example.Test ", tokenHash: new Uint8Array(32).fill(171), actor: "ann@example.test" });
    expect(fake.on("issue_calendar_token", "rpc")[0].payload).toEqual({ p_email: "ann@example.test", p_token_hash: "\\x" + "ab".repeat(32), p_actor: "ann@example.test" });
    expect(out.createdAt).toBe("2099-01-01T00:00:00.000Z");
  });

  it("issueResetCode calls issue_reset_code with a bytea hash and returns the expiry", async () => {
    fake.respondWith((c) => c.kind === "rpc" ? { data: "2099-01-01T00:15:00+00:00" } : undefined);
    const out = await supabaseDb.issueResetCode({ email: " Ann@Example.Test ", codeHash: new Uint8Array(32).fill(171), actor: "staff@example.test" });
    expect(fake.on("issue_reset_code", "rpc")[0].payload).toEqual({ p_email: "ann@example.test", p_code_hash: "\\x" + "ab".repeat(32), p_actor: "staff@example.test" });
    expect(out.expiresAt).toBe("2099-01-01T00:15:00.000Z");
  });

  it("redeemResetCode maps a false answer to one rejection and true to success", async () => {
    const args = { email: "ann@example.test", codeHash: new Uint8Array(32), passwordHash: "ph" };
    fake.respondWith((c) => c.kind === "rpc" ? { data: false } : undefined);
    await expect(supabaseDb.redeemResetCode(args)).rejects.toMatchObject({ status: 400, message: /didn't work/ });
    fake.respondWith((c) => c.kind === "rpc" ? { data: true } : undefined);
    await expect(supabaseDb.redeemResetCode(args)).resolves.toBeUndefined();
    expect(fake.on("redeem_reset_code", "rpc")[0].payload).toMatchObject({ p_email: "ann@example.test", p_new_password_hash: "ph" });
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

// One test per atomic RPC path (migration 0023): the app issues exactly one
// rpc() and zero table writes, so a failing call cannot leave a partial write.
describe("atomic RPC paths leave no partial write when the RPC fails (no network)", () => {
  const SU = "11111111-1111-4111-8111-111111111111";
  const HIST = "22222222-2222-4222-8222-222222222222";
  const SER = "33333333-3333-4333-8333-333333333333";
  const OPP = "44444444-4444-4444-8444-444444444444";
  const EV = "55555555-5555-4555-8555-555555555555";
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));
  const tableWrites = () => fake.calls.filter((c) => c.kind === "from" && c.op !== "select");
  const failRpc = (name: string, message: string) =>
    fake.respondWith((c) => c.kind === "rpc" && c.table === name ? { error: { message } } : undefined);

  // setAttendance resolves the signup's shift (one select), then makes one
  // set_attendance_bulk call with a single mark. False sends false (absent); null sends null (clear).
  const knowSignup = () =>
    fake.respondWith((c) => c.kind === "from" && c.table === "signups" && c.op === "select" && c.filters.some((f) => f.method === "eq" && f.args[0] === "id")
      ? { data: { opportunity_id: OPP } } : undefined);

  it("setAttendance (absent) calls set_attendance_bulk only; a failure writes nothing, a waitlist refusal is a 409, a missing signup a 404", async () => {
    knowSignup();
    failRpc("set_attendance_bulk", "boom");
    await expect(supabaseDb.setAttendance({ signupId: SU, attended: false, actor: "admin" })).rejects.toThrow(/boom/);
    expect(fake.on("set_attendance_bulk")[0].payload).toMatchObject({ p_opportunity_id: OPP, p_marks: [{ signup_id: SU, attended: false }], p_actor: "admin" });
    expect(tableWrites()).toHaveLength(0);
    fake.reset(); knowSignup();
    fake.respondWith((c) => c.kind === "rpc" && c.table === "set_attendance_bulk" ? { error: { code: "GZ005", message: "Move them into a confirmed spot first." } } : undefined);
    await expect(supabaseDb.setAttendance({ signupId: SU, attended: false, actor: "admin" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 409 });
    fake.reset(); knowSignup();
    fake.respondWith((c) => c.kind === "rpc" && c.table === "set_attendance_bulk" ? { error: { code: "P0002", message: "That signup is gone." } } : undefined);
    await expect(supabaseDb.setAttendance({ signupId: SU, attended: false, actor: "admin" }))
      .rejects.toMatchObject({ name: "NotFoundError", status: 404 });
    fake.reset(); // the signup row itself is gone: 404 before any RPC
    await expect(supabaseDb.setAttendance({ signupId: SU, attended: false, actor: "admin" }))
      .rejects.toMatchObject({ name: "NotFoundError", status: 404 });
    expect(fake.on("set_attendance_bulk")).toHaveLength(0);
  });

  it("a device check-in calls check_in_atomic and maps GZ013 to a 409; staff clear is one audited RPC (#186)", async () => {
    knowSignup();
    await supabaseDb.setAttendance({ signupId: SU, attended: true, actor: "qr:a@x.test", deviceId: "dev1" });
    expect(fake.on("check_in_atomic")[0].payload).toEqual({ p_signup_id: SU, p_device: "dev1", p_actor: "qr:a@x.test" });
    expect(fake.on("set_attendance_bulk")).toHaveLength(0);
    fake.reset(); knowSignup();
    fake.respondWith((c) => c.kind === "rpc" && c.table === "check_in_atomic" ? { error: { code: "GZ013", message: "This phone already checked in someone else for this shift. Ask your ASB advisor." } } : undefined);
    await expect(supabaseDb.setAttendance({ signupId: SU, attended: true, actor: "qr:b@x.test", deviceId: "dev1" }))
      .rejects.toMatchObject({ name: "DataRejection", status: 409, message: expect.stringMatching(/phone already checked in someone else/) });
    fake.reset();
    await supabaseDb.clearCheckinDevice({ signupId: SU, actor: "staff@x.test", reason: "shared phone" });
    expect(fake.on("clear_checkin_device")[0].payload).toEqual({ p_signup_id: SU, p_actor: "staff@x.test", p_reason: "shared phone" });
  });

  it("a staff absent mark that carries a deviceId still goes through set_attendance_bulk, never check_in_atomic", async () => {
    knowSignup();
    await supabaseDb.setAttendance({ signupId: SU, attended: false, actor: "staff@x.test", deviceId: "dev1" });
    expect(fake.on("set_attendance_bulk")[0].payload).toMatchObject({ p_opportunity_id: OPP, p_marks: [{ signup_id: SU, attended: false }], p_actor: "staff@x.test" });
    expect(fake.on("check_in_atomic")).toHaveLength(0);
  });

  it("setAttendanceMany calls set_attendance_bulk once per signup, in order, and nothing else", async () => {
    knowSignup();
    await supabaseDb.setAttendanceMany({ marks: [{ signupId: SU, attended: false }, { signupId: "su-2", attended: false }], actor: "admin" });
    expect(fake.on("set_attendance_bulk").map((c) => (c.payload as { p_marks: unknown }).p_marks)).toEqual([
      [{ signup_id: SU, attended: false }],
      [{ signup_id: "su-2", attended: false }],
    ]);
    expect(fake.on("set_attendance_bulk").every((c) => (c.payload as { p_actor: string }).p_actor === "admin")).toBe(true);
    expect(tableWrites()).toHaveLength(0);
  });

  it("setAttendanceMany stops at the first failure and reports how many were applied", async () => {
    knowSignup();
    failRpc("set_attendance_bulk", "boom");
    const r = await supabaseDb.setAttendanceMany({ marks: [{ signupId: SU, attended: false }, { signupId: "su-2", attended: false }], actor: "admin" });
    expect(r.applied).toBe(0);
    expect(r.failure).toBeDefined();
    expect(fake.on("set_attendance_bulk")).toHaveLength(1);
  });

  it("resolveTriageCard (att and hoursreq) calls resolve_triage_credit_decision only; a failure writes nothing", async () => {
    failRpc("resolve_triage_credit_decision", "boom");
    for (const cardId of [`att:${SU}`, `hoursreq:${SU}`]) {
      await expect(supabaseDb.resolveTriageCard({ cardId, decision: "yes", actor: "admin", sessionId: "s1" })).rejects.toThrow(/boom/);
    }
    expect(fake.on("resolve_triage_credit_decision")[0].payload)
      .toEqual({ p_card_id: `att:${SU}`, p_decision: "yes", p_actor: "admin", p_session_id: "s1" });
    expect(tableWrites().filter((c) => c.table !== "triage_snoozes")).toHaveLength(0);
  });

  it("resolveTriageCard maps the RPC result to the mock's shape", async () => {
    fake.respondWith((c) => c.kind === "rpc" ? { data: { ok: true, message: "Ann marked present", history_id: HIST } } : undefined);
    expect(await supabaseDb.resolveTriageCard({ cardId: `att:${SU}`, decision: "yes", actor: "admin" }))
      .toEqual({ ok: true, message: "Ann marked present", historyId: HIST });
  });

  it("undoTriageDecision on a credit decision calls undo_triage_credit_decision only; a failure writes nothing", async () => {
    fake.respondWith((c) => c.table === "triage_history" && c.op === "select"
      ? { data: { id: HIST, kind: "attendance", decision: "yes", reverted_at: null, revert_data: { kind: "attendance", signupId: SU } } }
      : undefined);
    failRpc("undo_triage_credit_decision", "boom");
    await expect(supabaseDb.undoTriageDecision({ historyId: HIST, actor: "admin" })).rejects.toThrow(/boom/);
    expect(fake.on("undo_triage_credit_decision")[0].payload).toEqual({ p_history_id: HIST, p_actor: "admin" });
    expect(tableWrites()).toHaveLength(0);
  });

  it("updateSeries (series and future scope) calls apply_series_schedule_reconciliation only; a failure writes nothing", async () => {
    const opp = {
      id: OPP, event_id: EV, series_id: SER, title: "T", description: "", location: "L", category: "",
      starts_at: "2099-03-02T17:00:00Z", ends_at: "2099-03-02T18:00:00Z", capacity: 3, hours_value: 1, bonus_hours: 0,
      color: "#000", image_url: null, status: "open", publish_at: null, created_by: "a", created_at: "2099-01-01T00:00:00Z",
    };
    fake.respondWith((c) => {
      if (c.table === "opportunity_series" && c.op === "select") {
        return { data: { id: SER, event_id: EV, title: "T", description: "", location: "L", start_time: "09:00", duration_minutes: 60,
          capacity: 3, hours_value: 1, bonus_hours: 0, schedule: { kind: "dates", dates: ["2099-03-02"] }, created_by: "a", created_at: "2099-01-01T00:00:00Z" } };
      }
      if (c.table === "opportunities" && c.op === "select") {
        return { data: c.filters.some((f) => f.method === "eq" && f.args[0] === "series_id") ? [opp] : opp };
      }
      return undefined;
    });
    failRpc("apply_series_schedule_reconciliation", "boom");
    for (const scope of ["series", "future"] as const) {
      await expect(supabaseDb.updateSeries({
        seriesId: SER, opportunityId: OPP, scope, template: { title: "New" },
        schedule: { kind: "dates", dates: ["2099-03-02", "2099-03-09"] }, actor: "admin",
      })).rejects.toThrow(/boom/);
    }
    const args = fake.on("apply_series_schedule_reconciliation")[0].payload as Record<string, unknown>;
    expect(args).toMatchObject({ p_series_id: SER, p_pivot_id: OPP, p_scope: "series", p_event_id: EV, p_actor: "admin", p_removed: [] });
    expect((args.p_added as unknown[])).toHaveLength(1);
    expect((args.p_retained as { id: string }[]).map((r) => r.id)).toEqual([OPP]);
    expect(tableWrites()).toHaveLength(0);
  });
});
