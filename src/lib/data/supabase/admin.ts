import type { DataAPI } from "../api";
import { AuditRow, auditFromRow } from "./rows";
import { client } from "./helpers";
import { rejectionFromPgError } from "../errors";
import type { RosterDiff } from "../core/roster";
import { cancellationRows, cancellationSeenKey } from "../core/cancellation-feed";

export const adminDb: Pick<
  DataAPI,
  "listAudit" | "getCancellationFeed" | "markCancellationFeedSeen" | "upsertRosterBatch"
> = {
  async listAudit(limit = 100) {
    const sb = client();
    const { data, error } = await sb.from("audit_log").select("*").order("at", { ascending: false }).limit(limit);
    if (error) throw new Error(`audit_log list failed: ${error.message}`);
    return (data ?? []).map((r) => auditFromRow(r as AuditRow));
  },

  async getCancellationFeed(staffEmail, now) {
    const sb = client();
    const since = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const [audit, setting] = await Promise.all([
      sb.from("audit_log").select("id, at, entity_id").eq("action", "signup.cancel")
        .gte("at", since).lte("at", now.toISOString()).order("at", { ascending: false }).limit(50),
      sb.from("app_settings").select("value").eq("key", cancellationSeenKey(staffEmail)).maybeSingle(),
    ]);
    if (audit.error) throw new Error(`audit_log cancellation read failed: ${audit.error.message}`);
    if (setting.error) throw new Error(`app_settings cancellation read failed: ${setting.error.message}`);
    const events = (audit.data ?? []).map((r) => ({ id: r.id, at: r.at, entityId: r.entity_id }));
    if (events.length === 0) return { rows: [] };
    const signupIds = [...new Set(events.map((e) => e.entityId))];
    const signupsResult = await sb.from("signups").select("id, student_email, student_name, opportunity_id").in("id", signupIds);
    if (signupsResult.error) throw new Error(`signups cancellation read failed: ${signupsResult.error.message}`);
    const signups = (signupsResult.data ?? []).map((r) => ({ id: r.id, studentEmail: r.student_email, studentName: r.student_name, opportunityId: r.opportunity_id }));
    if (signups.length === 0) return { rows: [] };
    const [opps, roster] = await Promise.all([
      sb.from("opportunities").select("id, title, starts_at, capacity, confirmed_count").in("id", [...new Set(signups.map((s) => s.opportunityId))]),
      sb.from("roster").select("email, first_name, last_name").in("email", [...new Set(signups.map((s) => s.studentEmail))]),
    ]);
    if (opps.error) throw new Error(`opportunities cancellation read failed: ${opps.error.message}`);
    if (roster.error) throw new Error(`roster cancellation read failed: ${roster.error.message}`);
    const shifts = (opps.data ?? []).map((r) => ({ id: r.id, title: r.title, startsAt: r.starts_at, capacity: r.capacity, confirmedCount: r.confirmed_count }));
    const names = new Map((roster.data ?? []).map((r) => [r.email.toLowerCase(), `${r.first_name} ${r.last_name}`.trim()]));
    return { rows: cancellationRows(events, signups, shifts, names, typeof setting.data?.value === "string" ? setting.data.value : null, now) };
  },

  async markCancellationFeedSeen(staffEmail, at) {
    const key = cancellationSeenKey(staffEmail);
    const { error } = await client().from("app_settings").upsert({ key, value: at, updated_by: staffEmail, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error(`app_settings cancellation cursor failed: ${error.message}`);
  },

  async upsertRosterBatch({ rows, dryRun, actor, fileName, diffHash }) {
    const { data, error } = await client().rpc("upsert_roster_batch", {
      p_rows: rows.map((r) => ({
        email: r.email, student_id: r.studentId, first_name: r.firstName, last_name: r.lastName,
        preferred_name: r.preferredName ?? null, grade_level: String(r.gradeLevel),
      })),
      p_dry_run: dryRun, p_actor: actor, p_file_name: fileName, p_diff_hash: diffHash ?? null,
    });
    if (error) throw rejectionFromPgError(error) ?? new Error(`upsert_roster_batch failed: ${error.message}`);
    return data as RosterDiff;
  },
};
