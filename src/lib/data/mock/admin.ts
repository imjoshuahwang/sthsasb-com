import type { DataAPI } from "../api";
import { planRosterImport, type RosterRecord } from "../core/roster";
import { allowedStudentDomain } from "../../auth";
import { id, store, log } from "./store";
import { buildPeriodGrades } from "../core/grading-export";
import { calendarDb } from "./calendar";

export const adminDb: Pick<DataAPI, "listAudit" | "exportPeriodGrades" | "upsertRosterBatch"> = {
  async listAudit(limit = 100) {
    return store().audit.slice(0, limit);
  },

  async exportPeriodGrades({ periodName, includeInactive, actor, now = new Date() }) {
    const s = store();
    const rows = buildPeriodGrades({
      periodName, includeInactive, now, settings: await calendarDb.getSettings(),
      people: [...s.roster.values()].map((r) => ({ email: r.email, name: `${r.firstName} ${r.lastName}`.trim(), gradeLevel: s.studentProfiles.has(r.email) ? s.studentProfiles.get(r.email)!.gradeLevel : r.gradeLevel, active: r.active })),
      entries: s.hours,
    });
    log(s, actor, "grades.export", "grading_period", periodName, `${rows.length} rows; inactive ${includeInactive ? "included" : "excluded"}`);
    return rows;
  },

  async upsertRosterBatch({ rows, dryRun, actor, fileName, diffHash }) {
    const s = store();
    const batchId = id(store(), "rb");
    // Plan and apply in one synchronous step: nothing can interleave.
    const { diff, next } = planRosterImport({
      rows, existing: s.roster.values(), dryRun, diffHash, domain: allowedStudentDomain(), batchId,
    });
    if (next) {
      s.roster = new Map(next.map((r: RosterRecord) => [r.email, r]));
      const counts = {
        new: diff.new.length, changed: diff.changed.length,
        unchanged: diff.unchanged, deactivated: diff.deactivated.length,
      };
      s.rosterImports.push({ id: batchId, actor, fileName, counts });
      log(s, actor, "roster.import", "roster", batchId,
        `Imported ${fileName || "roster file"}: ${counts.new} new, ${counts.changed} changed, ${counts.unchanged} unchanged, ${counts.deactivated} deactivated`);
    }
    return diff;
  },
};
