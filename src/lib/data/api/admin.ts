import type { RosterDiff, RosterImportRow } from "../core/roster";
import type { AsbMessage, AsbTask, AuditEvent, MessageChannel, PaperworkItem, PaperworkState, TaskStage } from "../../types";

export type { RosterDiff, RosterImportRow };

export interface AdminAPI {
  listAudit(limit?: number): Promise<AuditEvent[]>;
  listTasks(): Promise<AsbTask[]>;
  createTask(input: Omit<AsbTask, "id" | "createdAt">): Promise<AsbTask>;
  updateTaskStage(id: string, stage: TaskStage, actor: string): Promise<AsbTask>;
  listMessages(channel?: MessageChannel): Promise<AsbMessage[]>;
  sendMessage(input: Omit<AsbMessage, "id" | "createdAt">): Promise<AsbMessage>;
  listPaperwork(): Promise<PaperworkItem[]>;
  createPaperwork(input: Omit<PaperworkItem, "id" | "createdAt">): Promise<PaperworkItem>;
  updatePaperworkState(id: string, state: PaperworkState, actor: string): Promise<PaperworkItem>;
  /** One-time (but safely repeatable) load of the real ASB roster and its
   *  historical hours from src/lib/data/seed/roster.ts into the running
   *  backend. Manually triggered from /admin/import — never runs
   *  automatically, since an accidental re-run against a live Supabase
   *  database on every cold start would be dangerous. Already-known people
   *  and already-imported hours rows are skipped on a second run, so
   *  clicking the button twice never duplicates anything. */
  importRoster(actor: string): Promise<{
    studentsImported: number; studentsSkipped: number;
    staffImported: number; staffSkipped: number;
    hoursImported: number; hoursSkipped: number;
    /** Hours rows skipped because their email is not on the roster. */
    hoursSkippedUnknown: number;
    unknownHoursEmails: string[];
    /** Students not imported because the seed row has no valid 5-9 digit ID. */
    studentsBad: { email: string; reason: string }[];
    /** Every batch failure, in order. Empty means the import was clean. */
    errors: string[];
  }>;
  /** Dry run (preview) or commit of a roster file against public.roster.
   *  Commit needs the `hash` from the matching dry run. Never deletes rows:
   *  students missing from the file become inactive. Rejects (DataRejection)
   *  on a stale hash, bad rows, or an empty file. */
  upsertRosterBatch(input: {
    rows: RosterImportRow[]; dryRun: boolean; actor: string; fileName: string; diffHash?: string | null;
  }): Promise<RosterDiff>;
}
