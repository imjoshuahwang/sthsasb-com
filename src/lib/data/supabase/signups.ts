import type { DataAPI } from "../index";
import type { Opportunity, ResolvedSignup } from "../../types";
import { DataRejection } from "../errors";
import { NotFoundError } from "../core";
import { OpportunityRow, SignupRow, oppFromRow, signupFromRow } from "./rows";
import { client, logAudit, resolveRows, fetchOpportunityRow, fetchActiveSignupRows, resolveForOpportunity, touchStudent, fetchAllRows } from "./helpers";

export const signupsDb: Pick<
  DataAPI,
  "signUp" | "cancelSignup" | "listSignups" | "listSignupsForStudent" | "getSignup" | "setAttendance"
> = {
  async signUp({ opportunityId, studentEmail, studentName, wantsReminder }) {
    const sb = client();

    // Same eligibility gate as mock.ts, same messages: a finished event, a
    // `closed` event and a `draft`/`scheduled` one must all refuse. The UI-only
    // check in SignupButton is bypassable by calling the action directly, so
    // the two backends have to agree here or the guard is decorative.
    const gateRow = await fetchOpportunityRow(sb, opportunityId);
    if (!gateRow) throw new DataRejection(404, "That opportunity no longer exists.");
    const gate = oppFromRow(gateRow);
    if (gate.status !== "open") {
      throw new DataRejection(
        409,
        gate.status === "closed"
          ? "Signups are closed for this event."
          : "That event isn't open for signups yet.",
      );
    }
    if (new Date(gate.endsAt).getTime() <= Date.now()) {
      throw new DataRejection(409, "That event has already ended.");
    }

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
          throw new Error(`signups insert failed: ${insertErr.message}`);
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
      if (messageError) throw new Error(`student message insert failed: ${messageError.message}`);
    }
    await logAudit(sb, actor, asAdmin ? "signup.remove" : "signup.cancel", "signup", su.id,
      `${asAdmin ? "Removed" : "Cancelled"} ${su.student_name}${reason ? ` — ${reason}` : ""}`);
  },

  async listSignups(opportunityId) {
    return resolveForOpportunity(client(), opportunityId);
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

  async setAttendance({ signupId, attended, actor }) {
    const sb = client();
    const { data: suData, error: suErr } = await sb.from("signups").select("*").eq("id", signupId).maybeSingle();
    if (suErr) throw new Error(`signups select failed: ${suErr.message}`);
    if (!suData) throw new NotFoundError(`signup ${signupId} not found`);
    const su = suData as SignupRow;

    // Waitlist guard, mirroring mock.ts: a waitlisted student never worked the
    // shift, so awarding hours is always a mistake. Un-ticking stays allowed at
    // any slot so a past mis-award can still be undone (signups-view.tsx keeps
    // an already-ticked waitlist checkbox clickable for exactly that reason).
    if (attended && su.opportunity_id) {
      const resolved = await resolveForOpportunity(sb, su.opportunity_id);
      if (resolved.find((x) => x.id === signupId)?.slot === "waitlist") {
        throw new Error("That student is on the waitlist — move them into a confirmed spot before marking attendance.");
      }
    }

    const { error: updErr } = await sb.from("signups").update({ attended }).eq("id", signupId);
    if (updErr) throw new Error(`signups attendance update failed: ${updErr.message}`);

    const oppRow = su.opportunity_id ? await fetchOpportunityRow(sb, su.opportunity_id) : null;
    const opportunity = oppRow ? oppFromRow(oppRow) : null;

    // Double-award guard. The signup_id lookup is the existing guard and is
    // kept exactly as it was; two things are added around it.
    //
    // (1) `.maybeSingle()` used to be the read, which THROWS the moment two
    //     rows already exist for one signup — so the one situation the guard
    //     is for was also the one it could not report. It is now a plain
    //     select, and "any row exists" is the check.
    // (2) Read-then-insert is not atomic on its own: two admins ticking the
    //     same box at once can both see zero rows. Migration 0014 closes that
    //     for good with a partial unique index on signup_id, and the insert
    //     below treats its unique violation as success. The re-read/dedupe
    //     after the insert is the fallback for a database that has this code
    //     but not yet 0014 — migrations here are applied by hand, so that
    //     combination genuinely occurs during a deploy.
    const { data: existingRows, error: hoursErr } = await sb
      .from("hours_entries").select("id, created_at").eq("signup_id", signupId)
      .order("created_at", { ascending: true });
    if (hoursErr) throw new Error(`hours_entries lookup failed: ${hoursErr.message}`);
    const existingHours = (existingRows ?? []) as { id: string; created_at: string }[];

    // hoursValue is the base credit and bonusHours is ADDITIVE on top of it —
    // never a replacement rate. The entry stores the total; the audit row
    // below is what records which half came from where.
    const base = opportunity?.hoursValue ?? 0;
    const bonus = opportunity?.bonusHours ?? 0;
    const total = base + bonus;

    if (attended && existingHours.length === 0 && opportunity) {
      const { error: insErr } = await sb.from("hours_entries").insert({
        student_email: su.student_email, student_name: su.student_name,
        signup_id: signupId, opportunity_id: opportunity.id, opportunity_title: opportunity.title,
        hours: total, source: "attendance", created_by: actor,
        note: bonus > 0 ? `${base}h base + ${bonus}h bonus` : null,
      });
      // 23505 is Postgres' unique_violation. Once migration 0014's partial
      // unique index on signup_id is applied, that is exactly what the LOSING
      // side of a concurrent double-confirm gets — and it means the database
      // did its job: one award exists. Reporting it as a failure would show
      // Mr. Pham an error for an operation that ended in the correct state, and
      // would tempt him to click again. So it is success, not an error.
      if (insErr && (insErr as { code?: string }).code !== "23505") {
        throw new Error(`hours_entries insert failed: ${insErr.message}`);
      }

      // Race repair, per (2) above. Still here on purpose even though 0014
      // makes it unreachable: this project applies migrations BY HAND through
      // the Supabase SQL editor (docs/data-backend.md), so there is a real
      // window where this code is deployed and 0014 is not yet applied. Until
      // it is, this is the only thing keeping a lost race from double-awarding.
      // Keep the earliest entry, drop anything else.
      const { data: afterRows, error: afterErr } = await sb
        .from("hours_entries").select("id, created_at").eq("signup_id", signupId)
        .order("created_at", { ascending: true });
      if (afterErr) throw new Error(`hours_entries lookup failed: ${afterErr.message}`);
      const all = (afterRows ?? []) as { id: string; created_at: string }[];
      if (all.length > 1) {
        const extras = all.slice(1).map((r) => r.id);
        const { error: dedupeErr } = await sb.from("hours_entries").delete().in("id", extras);
        if (dedupeErr) throw new Error(`hours_entries dedupe failed: ${dedupeErr.message}`);
        await logAudit(sb, actor, "hours.dedupe", "signup", signupId,
          `Removed ${extras.length} duplicate attendance award(s) for ${su.student_name}`);
      }
    } else if (!attended && existingHours.length > 0) {
      const { error: delErr } = await sb.from("hours_entries").delete().eq("signup_id", signupId);
      if (delErr) throw new Error(`hours_entries delete failed: ${delErr.message}`);
    }

    await logAudit(sb, actor, "signup.attendance", "signup", signupId,
      `${su.student_name}: ${attended
        ? `attended (+${total}h = ${base}h base + ${bonus}h bonus)`
        : "marked not attended"}`);
  },

};
