import type { DataAPI } from "../api";
import type { Opportunity, ResolvedSignup } from "../../types";
import { NotFoundError, assertAttendanceAllowed, cleanReflection } from "../core";
import { assertSlipGate } from "./slips";
import { mapPostgresError } from "../core/signups";
import { OpportunityRow, SignupRow, oppFromRow, signupFromRow } from "./rows";
import { client, resolveRows, resolveForOpportunity, fetchActiveSignupRows, chunk, touchStudent, resolveStudentName, fetchAllRows, fetchOpportunityRow } from "./helpers";
import { rosterFkRejection } from "../errors";

/** Triage fails fast on a waitlisted card before the credit RPC runs; the
 *  database refuses it too (GZ005). */
export async function assertNotWaitlisted(signupId: string) {
  const sb = client();
  const { data, error } = await sb.from("signups").select("opportunity_id").eq("id", signupId).maybeSingle();
  if (error) throw new Error(`signups select failed: ${error.message}`);
  if (!data) return; // the RPC reports a missing signup itself
  const oppId = (data as { opportunity_id: string | null }).opportunity_id;
  if (!oppId) return;
  const resolved = await resolveForOpportunity(sb, oppId);
  assertAttendanceAllowed({ attended: true, slot: resolved.find((x) => x.id === signupId)?.slot });
}

/** One RPC result with one error mapping: GZxxx / 23P01 / roster FK become the same
 *  DataRejection the mock throws; P0002 is a 404; anything else is a failure. */
function unwrap<T = unknown>(fn: string, res: { data: unknown; error: { code?: string; message: string } | null }): T {
  const { data, error } = res;
  if (error) {
    if (error.code === "P0002") throw new NotFoundError(error.message);
    const known = rosterFkRejection(error) ?? mapPostgresError(error);
    if (known) throw known;
    throw new Error(`${fn} failed: ${error.message}`);
  }
  return data as T;
}

export const signupsDb: Pick<
  DataAPI,
  "signUp" | "cancelSignup" | "listSignups" | "listSignupsForOpportunities" | "listSignupsForStudent" | "setAttendance" | "clearCheckinDevice" | "setAttendanceMany" | "setReflection"
> = {
  async signUp({ opportunityId, studentEmail, requestId }) {
    const sb = client();
    // Permission slip (#178): early, friendly mirror of the 0043 trigger (GZ012),
    // which still fires inside signup_atomic's insert and is the real enforcement.
    const gateRow = await fetchOpportunityRow(sb, opportunityId);
    // A missing row is signup_atomic's to report.
    if (gateRow) await assertSlipGate(oppFromRow(gateRow).eventId, studentEmail);
    await touchStudent(sb, studentEmail, await resolveStudentName(sb, studentEmail));
    // Gate, roster, grade, overlap, slot and idempotency all live in
    // signup_atomic. A repeat (same request id, or same student + shift)
    // replays the existing row. Seam: a future "swap" is one more optional
    // arg here (p_swap_from) and one branch in the function.
    const out = unwrap<{ signup: SignupRow; slot: "confirmed" | "waitlist"; position: number }>("signup_atomic", await sb.rpc("signup_atomic", {
      p_opportunity_id: opportunityId, p_email: studentEmail, p_wants_reminder: false,
      p_request_id: requestId ?? null, p_actor: studentEmail,
    }));
    return { ...signupFromRow(out.signup), slot: out.slot, position: Number(out.position) };
  },

  async cancelSignup({ signupId, actor, asAdmin, reason, studentMessage }) {
    unwrap("cancel_signup", await client().rpc("cancel_signup", {
      p_signup_id: signupId, p_actor: actor, p_as_staff: !!asAdmin,
      p_reason: reason ?? null, p_student_message: studentMessage ?? null,
    }));
  },

  async listSignups(opportunityId) {
    return resolveForOpportunity(client(), opportunityId);
  },

  async listSignupsForOpportunities(opportunityIds) {
    const sb = client();
    const out: ResolvedSignup[] = [];
    // Per 200-id chunk: one capacity query plus the paged signup read, so the
    // query count never grows with the number of shifts or signups per shift.
    for (const ids of chunk([...new Set(opportunityIds)], 200)) {
      const [capacities, rows] = await Promise.all([
        fetchAllRows<{ id: string; capacity: number }>("opportunities select failed", (from, to) =>
          sb.from("opportunities").select("id, capacity").in("id", ids).order("id", { ascending: true }).range(from, to)),
        fetchActiveSignupRows(sb, ids),
      ]);
      const capOf = new Map(capacities.map((o) => [o.id, o.capacity]));
      const by = new Map<string, SignupRow[]>();
      for (const r of rows) by.set(r.opportunity_id, [...(by.get(r.opportunity_id) ?? []), r]);
      for (const [oppId, list] of by) out.push(...resolveRows(list, capOf.get(oppId) ?? 0));
    }
    return out;
  },

  async listSignupsForStudent(studentEmail) {
    const sb = client();
    const mine = await fetchAllRows<SignupRow>("signups list failed", (from, to) => sb
      .from("signups").select("*").eq("student_email", studentEmail).eq("state", "active")
      .order("created_at", { ascending: true }).order("id", { ascending: true })
      .range(from, to));
    const oppIds = [...new Set(mine.map((r) => r.opportunity_id))];
    if (oppIds.length === 0) return [];

    // Bulk-fetch every opportunity the student is signed up for, plus every
    // active signup across all of them, in two round trips instead of two
    // per opportunity — this runs on every "/" load for a signed-in student.
    const [oppsRes, activeRows] = await Promise.all([
      sb.from("opportunities").select("*").in("id", oppIds),
      fetchActiveSignupRows(sb, oppIds),
    ]);
    if (oppsRes.error) throw new Error(`opportunities select failed: ${oppsRes.error.message}`);
    const opportunities = new Map<string, Opportunity>();
    for (const r of (oppsRes.data ?? []) as OpportunityRow[]) opportunities.set(r.id, oppFromRow(r));
    const grouped = new Map<string, SignupRow[]>();
    for (const r of activeRows) {
      const list = grouped.get(r.opportunity_id) ?? [];
      list.push(r);
      grouped.set(r.opportunity_id, list);
    }

    const results: (ResolvedSignup & { opportunity: Opportunity })[] = [];
    for (const oppId of oppIds) {
      const opportunity = opportunities.get(oppId);
      if (!opportunity) continue;
      const resolved = resolveRows(grouped.get(oppId) ?? [], opportunity.capacity);
      for (const r of resolved) {
        if (r.studentEmail === studentEmail) results.push({ ...r, opportunity });
      }
    }
    return results;
  },

  async clearCheckinDevice({ signupId, actor, reason }) {
    unwrap("clear_checkin_device", await client().rpc("clear_checkin_device",
      { p_signup_id: signupId, p_actor: actor, p_reason: reason }));
  },

  async setAttendance({ signupId, attended, actor, deviceId }) {
    if (attended) await assertNotWaitlisted(signupId);
    // Student check-in (#186): one RPC that refuses a second student on this phone (GZ013).
    if (deviceId && attended) {
      unwrap("check_in_atomic", await client().rpc("check_in_atomic",
        { p_signup_id: signupId, p_device: deviceId, p_actor: actor }));
      return;
    }
    // One transaction in the database (migration 0023): waitlist guard,
    // attendance flag, hours award/removal and audit row commit or roll back
    // together.
    const sb = client();
    const { data, error } = await sb.from("signups").select("opportunity_id").eq("id", signupId).maybeSingle();
    if (error) throw new Error(`signups select failed: ${error.message}`);
    if (!data) throw new NotFoundError(`signup ${signupId} not found`);
    // Unticking clears the mark (null), it is not "absent".
    unwrap("set_attendance_bulk", await sb.rpc("set_attendance_bulk", {
      p_opportunity_id: (data as { opportunity_id: string }).opportunity_id,
      p_marks: [{ signup_id: signupId, attended: attended ? true : null }],
      p_actor: actor, p_batch_id: crypto.randomUUID(),
    }));
  },

  async setReflection({ signupId, studentEmail, text }) {
    cleanReflection(text); // same too-long refusal as the mock, before the round trip
    const r = unwrap<{ reflection: string | null; reflected_at: string | null }>("set_signup_reflection", await client().rpc("set_signup_reflection",
      { p_signup_id: signupId, p_email: studentEmail, p_text: text }));
    return { reflection: r.reflection, reflectedAt: r.reflected_at };
  },

  async setAttendanceMany({ marks, actor }) {
    let applied = 0;
    for (const m of marks) {
      try { await signupsDb.setAttendance({ ...m, actor }); } catch (failure) { return { applied, failure }; }
      applied++;
    }
    return { applied };
  },
};
