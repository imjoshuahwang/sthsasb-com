import type { DataAPI } from "../api";
import { AuditRow, auditFromRow } from "./rows";
import { client } from "./helpers";
import { rejectionFromPgError } from "../errors";
import type { RosterDiff } from "../core/roster";

export const adminDb: Pick<
  DataAPI,
  "listAudit" | "upsertRosterBatch"
> = {
  async listAudit(limit = 100) {
    const sb = client();
    const { data, error } = await sb.from("audit_log").select("*").order("at", { ascending: false }).limit(limit);
    if (error) throw new Error(`audit_log list failed: ${error.message}`);
    return (data ?? []).map((r) => auditFromRow(r as AuditRow));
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
