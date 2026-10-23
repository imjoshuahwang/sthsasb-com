import type { DataAPI } from "../api";
import { planRosterImport, type RosterRecord } from "../core/roster";
import { allowedStudentDomain } from "../../auth";
import { id, store, log } from "./store";

export const adminDb: Pick<DataAPI, "listAudit" | "upsertRosterBatch"> = {
  async listAudit(limit = 100) {
    return store().audit.slice(0, limit);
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
