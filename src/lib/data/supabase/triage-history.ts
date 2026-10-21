import { type SupabaseClient } from "@supabase/supabase-js";
import { type TriageCard, type TriageDecision, type TriageHistoryEntry } from "../../types";
import { triageKindFromCardId, type TriageRevertData } from "../core";
import { HoursRequestRow, hoursRequestFromRow } from "./rows";
import { logAudit } from "./audit";

// ---------------------------------------------------------------------------
// Triage decision history — mirrors the shape in mock.ts exactly (see the
// comment on TriageRevertData there for why this isn't "the opposite of the
// decision" but an explicit snapshot of what to restore).
// ---------------------------------------------------------------------------

export interface TriageHistoryRow {
  id: string; session_id: string; card_id: string; kind: TriageCard["kind"]; decision: TriageDecision;
  summary: string; actor: string; at: string; reverted_at: string | null; reverted_by: string | null;
  revert_data: TriageRevertData;
}

export function triageHistoryEntryFromRow(r: TriageHistoryRow): TriageHistoryEntry {
  return {
    id: r.id, sessionId: r.session_id, cardId: r.card_id, kind: r.kind, decision: r.decision,
    summary: r.summary, actor: r.actor, at: r.at, revertedAt: r.reverted_at, revertedBy: r.reverted_by,
  };
}

export async function insertTriageHistory(
  sb: SupabaseClient, sessionId: string, cardId: string, decision: TriageDecision,
  summary: string, actor: string, revert: TriageRevertData,
): Promise<string> {
  const { data, error } = await sb.from("triage_history").insert({
    session_id: sessionId, card_id: cardId, kind: triageKindFromCardId(cardId), decision,
    summary, actor, revert_data: revert,
  }).select("id").single();
  if (error) throw new Error(`triage_history insert failed: ${error.message}`);
  return (data as { id: string }).id;
}

/** The inverse of exactly what resolveTriageCard did for this one row —
 *  restoring the pre-decision state, not just flipping the decision. Refuses
 *  rather than guesses when the underlying record has moved on since, so
 *  undo can never silently stomp a newer, unrelated change. */
export async function revertOneTriageEntry(
  sb: SupabaseClient, row: TriageHistoryRow, actor: string,
): Promise<{ ok: boolean; message: string }> {
  if (row.reverted_at) return { ok: false, message: "Already undone." };
  const r = row.revert_data;

  if (r.kind === "attendance") {
    const { data, error } = await sb.from("signups").select("student_name, attended").eq("id", r.signupId).maybeSingle();
    if (error) throw new Error(`signups select failed: ${error.message}`);
    if (!data) return { ok: false, message: "That signup no longer exists." };
    const su = data as { student_name: string; attended: boolean | null };
    if (su.attended !== (row.decision === "yes")) {
      return { ok: false, message: "Attendance has changed since — undo it by hand instead." };
    }
    const { error: updateError } = await sb.from("signups").update({ attended: null }).eq("id", r.signupId);
    if (updateError) throw new Error(`signups update failed: ${updateError.message}`);
    const { error: deleteError } = await sb.from("hours_entries").delete().eq("signup_id", r.signupId);
    if (deleteError) throw new Error(`hours_entries delete failed: ${deleteError.message}`);
    await logAudit(sb, actor, "triage.undo", "signup", r.signupId, `Undid attendance decision for ${su.student_name}`);
  } else if (r.kind === "hours_request") {
    const { data, error } = await sb.from("hours_requests").select("*").eq("id", r.requestId).maybeSingle();
    if (error) throw new Error(`hours_requests select failed: ${error.message}`);
    if (!data) return { ok: false, message: "That request no longer exists." };
    const req = hoursRequestFromRow(data as HoursRequestRow);
    const decidedStatus = row.decision === "yes" ? "approved" : "denied";
    if (req.status !== decidedStatus) {
      return { ok: false, message: "That request has changed since — undo it by hand instead." };
    }
    const { error: updateError } = await sb.from("hours_requests")
      .update({ status: "pending", resolved_at: null, resolved_by: null }).eq("id", r.requestId);
    if (updateError) throw new Error(`hours_requests update failed: ${updateError.message}`);
    if (r.awardedHoursEntryId) {
      const { error: deleteError } = await sb.from("hours_entries").delete().eq("id", r.awardedHoursEntryId);
      if (deleteError) throw new Error(`hours_entries delete failed: ${deleteError.message}`);
    }
    await logAudit(sb, actor, "triage.undo", "hours_request", r.requestId,
      `Undid ${decidedStatus} decision for ${req.studentName}'s ${req.hours}h request`);
  } else if (r.kind === "staffing") {
    const { data, error } = await sb.from("triage_decisions").select("card_id").eq("card_id", r.cardId).maybeSingle();
    if (error) throw new Error(`triage_decisions select failed: ${error.message}`);
    if (!data) return { ok: false, message: "Already back in the queue." };
    const { error: deleteError } = await sb.from("triage_decisions").delete().eq("card_id", r.cardId);
    if (deleteError) throw new Error(`triage_decisions delete failed: ${deleteError.message}`);
    await logAudit(sb, actor, "triage.undo", "triage_card", r.cardId, "Undid staffing decision — back in the queue");
  } else if (r.kind === "clubs_batch") {
    const decidedStatus = row.decision === "yes" ? "approved" : "deferred";
    const { data, error } = await sb.from("club_submissions")
      .update({ review_status: "pending", reviewed_by: null, reviewed_at: null })
      .in("id", r.clubIds).eq("review_status", decidedStatus)
      .select("id");
    if (error) throw new Error(`club_submissions revert failed: ${error.message}`);
    const reverted = (data ?? []).length;
    if (reverted === 0) return { ok: false, message: "Those club files have all changed since — nothing to undo." };
    await logAudit(sb, actor, "triage.undo", "club", "batch", `Undid batch club decision — ${reverted} file(s) back to pending`);
  } else {
    const { data, error } = await sb.from("triage_snoozes").select("card_id").eq("card_id", r.cardId).maybeSingle();
    if (error) throw new Error(`triage_snoozes select failed: ${error.message}`);
    if (!data) return { ok: false, message: "Already back in the queue." };
    const { error: deleteError } = await sb.from("triage_snoozes").delete().eq("card_id", r.cardId);
    if (deleteError) throw new Error(`triage_snoozes delete failed: ${deleteError.message}`);
    await logAudit(sb, actor, "triage.undo", "triage_card", r.cardId, "Undid snooze — back in the queue");
  }

  const { error: markError } = await sb.from("triage_history")
    .update({ reverted_at: new Date().toISOString(), reverted_by: actor }).eq("id", row.id);
  if (markError) throw new Error(`triage_history update failed: ${markError.message}`);
  return { ok: true, message: "Undone." };
}
