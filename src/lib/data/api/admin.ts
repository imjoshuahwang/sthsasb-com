import type { RosterDiff, RosterImportRow } from "../core/roster";
import type { AuditEvent } from "../../types";

export type { RosterDiff, RosterImportRow };

export interface AdminAPI {
  listAudit(limit?: number): Promise<AuditEvent[]>;
  /** Dry run (preview) or commit of a roster file against public.roster.
   *  Commit needs the `hash` from the matching dry run. Never deletes rows:
   *  students missing from the file become inactive. Rejects (DataRejection)
   *  on a stale hash, bad rows, or an empty file. */
  upsertRosterBatch(input: {
    rows: RosterImportRow[]; dryRun: boolean; actor: string; fileName: string; diffHash?: string | null;
  }): Promise<RosterDiff>;
}
