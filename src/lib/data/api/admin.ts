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
  /** Dry run (preview) or commit of a roster file against public.roster.
   *  Commit needs the `hash` from the matching dry run. Never deletes rows:
   *  students missing from the file become inactive. Rejects (DataRejection)
   *  on a stale hash, bad rows, or an empty file. */
  upsertRosterBatch(input: {
    rows: RosterImportRow[]; dryRun: boolean; actor: string; fileName: string; diffHash?: string | null;
  }): Promise<RosterDiff>;
}
