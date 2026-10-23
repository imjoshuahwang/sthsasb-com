import type { DataAPI } from "../api";
import type { Opportunity, ResolvedSignup } from "../../types";
import { DataRejection, writeError } from "../errors";
import { NotFoundError, assertAttendanceAllowed, assertSignupOpen } from "../core";
import { assertSlipGate } from "./slips";
import { OpportunityRow, SignupRow, oppFromRow, signupFromRow } from "./rows";
import { callRpc, client, logAudit, resolveRows, fetchOpportunityRow, fetchActiveSignupRows, resolveForOpportunity, chunk, touchStudent, resolveStudentName, fetchAllRows } from "./helpers";

/** The waitlist is a derived slot (position vs capacity), which the 0023 RPC's
 *  state check cannot see, so the guard stays here and mirrors the mock. */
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

export const signupsDb: Pick<
  DataAPI,
  "signUp" | "cancelSignup" | "listSignups" | "listSignupsForOpportunities" | "listSignupsForStudent" | "getSignup" | "setAttendance" | "clearCheckinDevice" | "setAttendanceMany"
> = {
  async signUp({ opportunityId, studentEmail, wantsReminder }) {
    const sb = client();

    // Same eligibility gate as mock.ts, same messages: a finished event, a
    // `closed` event and a `draft`/`scheduled` one must all refuse. The UI-only
    // check in SignupButton is bypassable by calling the action directly, so
    // the two backends have to agree here or the guard is decorative.
    const gateRow = await fetchOpportunityRow(sb, opportunityId);
    if (!gateRow) throw new DataRejection(404, "That opportunity no longer exists.");
    const gate = oppFromRow(gateRow);
    assertSignupOpen(gate);
    // Permission slip (#178): early, friendly mirror of the 0043 trigger (GZ012).
    await assertSlipGate(gate.eventId, studentEmail);

    const studentName = await resolveStudentName(sb, studentEmail);
    await touchStudent(sb, studentEmail, studentName);

    const { data: existing, error: existingErr } = await sb
      .from("signups").select("*")
      .eq("opportunity_id", opportunityId).eq("student_email", studentEmail).eq("state", "active")
      .maybeSingle();
    if (existingErr) throw new Error(`signups lookup failed: ${existingErr.message}`);

    let signupId: string;
    if (existing) {
      signupId = (existing as SignupRow).id;
    } else {
      const { data: inserted, error: insertErr } = await sb.from("signups").insert({
        opportunity_id: opportunityId, student_email: studentEmail, student_name: studentName,
        state: "active", attended: null, wants_reminder: !!wantsReminder,
      }).select().single();
      if (insertErr) {
        // Unique violation (23505) = a concurrent request won the race and
        // already created the active signup — fall back to it, matching
        // mock.ts's idempotent "already signed up" behavior.
        if (insertErr.code === "23505") {
          const { data: winner, error: winnerErr } = await sb
            .from("signups").select("*")
            .eq("opportunity_id", opportunityId).eq("student_email", studentEmail).eq("state", "active")
            .single();
          if (winnerErr) throw new Error(`signups race-recovery failed: ${winnerErr.message}`);
          signupId = (winner as SignupRow).id;
        } else {
          throw writeError("signups insert", insertErr);
        }
      } else {
        signupId = (inserted as SignupRow).id;
      }
    }

    const resolved = await resolveForOpportunity(sb, opportunityId);
    const r = resolved.find((x) => x.id === signupId);
    if (!r) throw new Error("signup resolution failed after write");
    if (!existing) {
      await logAudit(sb, studentEmail, "signup.create", "signup", r.id,
        `${studentName} signed up (${r.slot}${r.slot === "waitlist" ? ` #${r.position}` : ""})`);
    }
    return r;
  },

  async cancelSignup({ signupId, actor, asAdmin, reason, studentMessage }) {
    const sb = client();

    // Ownership guard, mirroring mock.ts: signup ids are guessable, so a
    // student may only cancel their own. The pre-read exists to produce a
    // clear error instead of a silent no-op; the student_email filter added to
    // the UPDATE below is what actually holds if the row changes underneath us.
    let ownerEmail: string | null = null;
    if (!asAdmin) {
      const { data: owner, error: ownerErr } = await sb
        .from("signups").select("student_email").eq("id", signupId).maybeSingle();
      if (ownerErr) throw new Error(`signups lookup failed: ${ownerErr.message}`);
      if (!owner) throw new NotFoundError(`signup ${signupId} not found`);
      ownerEmail = (owner as { student_email: string }).student_email;
      if ((ownerEmail ?? "").trim().toLowerCase() !== actor.trim().toLowerCase()) {
        throw new Error("That signup isn't yours to cancel.");
      }
    }

    let update = sb
      .from("signups")
      .update({ state: asAdmin ? "removed_admin" : "cancelled_self", state_changed_by: actor, state_reason: reason ?? null })
      .eq("id", signupId).eq("state", "active");
    // Compare against the stored address, not `actor`: the pre-read matched
    // case-insensitively, but `.eq` is exact and a case mismatch here would
    // silently no-op a legitimate self-cancel.
    if (!asAdmin && ownerEmail) update = update.eq("student_email", ownerEmail);
    const { data, error } = await update.select().single();
    if (error) {
      if (error.code === "PGRST116") {
        // No active row matched the update. A non-admin caller already had
        // its existence confirmed by the owner pre-read above, so this means
        // "already cancelled/removed" — an idempotent no-op. An admin caller
        // skipped that pre-read, so tell a genuinely unknown id (404) apart
        // from an already-cancelled one (no-op) with a follow-up check.
        if (asAdmin) {
          const { data: exists, error: existsErr } = await sb
            .from("signups").select("id").eq("id", signupId).maybeSingle();
          if (existsErr) throw new Error(`signups lookup failed: ${existsErr.message}`);
          if (!exists) throw new NotFoundError(`signup ${signupId} not found`);
        }
        return; // already cancelled/removed — idempotent no-op
      }
      throw new Error(`signups cancel failed: ${error.message}`);
    }
    const su = data as SignupRow;
    if (asAdmin && studentMessage?.trim()) {
      const { error: messageError } = await sb.from("student_messages").insert({
        student_email: su.student_email, body: studentMessage.trim(), author: actor, signup_id: su.id,
      });
      if (messageError) throw writeError("student message insert", messageError);
    }
    await logAudit(sb, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.student_name}${reason ? ` — ${reason}` : ""}`);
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

  async getSignup(signupId) {
    const sb = client();
    const { data, error } = await sb.from("signups").select("*").eq("id", signupId).maybeSingle();
    if (error) throw new Error(`signups select failed: ${error.message}`);
    return data ? signupFromRow(data as SignupRow) : null;
  },

  async clearCheckinDevice({ signupId, actor, reason }) {
    await callRpc<null>(client().rpc("clear_checkin_device",
      { p_signup_id: signupId, p_actor: actor, p_reason: reason }), "clear_checkin_device", signupId);
  },

  async setAttendance({ signupId, attended, actor, deviceId }) {
    if (attended) await assertNotWaitlisted(signupId);
    // Student check-in (#186): one RPC that refuses a second student on this phone (GZ013).
    if (deviceId && attended) {
      await callRpc<null>(client().rpc("check_in_atomic",
        { p_signup_id: signupId, p_device: deviceId, p_actor: actor }), "check_in_atomic", signupId);
      return;
    }
    // One transaction in the database (migration 0023): waitlist guard,
    // attendance flag, hours award/removal and audit row commit or roll back
    // together.
    await callRpc<null>(client().rpc("set_attendance_atomic",
      { p_signup_id: signupId, p_attended: attended, p_actor: actor }), "set_attendance_atomic", signupId);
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
