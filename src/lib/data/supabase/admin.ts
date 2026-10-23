import type { DataAPI } from "../api";
import { AuditRow, auditFromRow } from "./rows";
import { client, fetchAllRows, logAudit } from "./helpers";
import { buildPeriodGrades, gradingExportWindow } from "../core/grading-export";
import { shiftDateBy } from "../../opportunities/schedule";
import { calendarDb } from "./calendar";
import { rejectionFromPgError } from "../errors";
import type { RosterDiff } from "../core/roster";

export const adminDb: Pick<
  DataAPI,
  "listAudit" | "exportPeriodGrades" | "upsertRosterBatch"
> = {
  async listAudit(limit = 100) {
    const sb = client();
    const { data, error } = await sb.from("audit_log").select("*").order("at", { ascending: false }).limit(limit);
    if (error) throw new Error(`audit_log list failed: ${error.message}`);
    return (data ?? []).map((r) => auditFromRow(r as AuditRow));
  },

  async exportPeriodGrades({ periodName, includeInactive, actor, now = new Date() }) {
    const sb = client();
    const settings = await calendarDb.getSettings();
    const { period, start } = gradingExportWindow(settings, periodName);
    // The same earned-entry predicate as v_student_totals and student home:
    // voided_at IS NULL and created_at <= now(). The broad UTC bounds cover
    // either Pacific offset; buildPeriodGrades applies exact school dates.
    const [roster, profiles, entries] = await Promise.all([
      fetchAllRows<{ email: string; first_name: string; last_name: string; grade_level: number | null; active: boolean }>(
        "roster export failed", (from, to) => sb.from("roster").select("email,first_name,last_name,grade_level,active").order("email").range(from, to)),
      fetchAllRows<{ email: string; grade_level: number | null }>(
        "student grades export failed", (from, to) => sb.from("students").select("email,grade_level").order("email").range(from, to)),
      fetchAllRows<{ student_email: string; created_at: string; hours: number | string }>(
        "hours export failed", (from, to) => sb.from("hours_entries").select("student_email,created_at,hours")
          .is("voided_at", null)
          .gte("created_at", `${start ? shiftDateBy(start, -1) : "0001-01-01"}T00:00:00Z`)
          .lt("created_at", `${shiftDateBy(period.closes_on, 2)}T00:00:00Z`)
          .lte("created_at", now.toISOString()).order("created_at").order("id").range(from, to)),
    ]);
    const grades = new Map(profiles.map((p) => [p.email, p.grade_level]));
    const rows = buildPeriodGrades({
      periodName, includeInactive, now, settings,
      people: roster.map((r) => ({ email: r.email, name: `${r.first_name} ${r.last_name}`.trim(), gradeLevel: grades.has(r.email) ? grades.get(r.email)! : r.grade_level, active: r.active })),
      entries: entries.map((e) => ({ studentEmail: e.student_email, createdAt: e.created_at, hours: Number(e.hours) })),
    });
    await logAudit(sb, actor, "grades.export", "grading_period", periodName, `${rows.length} rows; inactive ${includeInactive ? "included" : "excluded"}`);
    return rows;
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
