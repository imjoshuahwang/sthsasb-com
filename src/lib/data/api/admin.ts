import type { AsbMessage, AsbTask, AuditEvent, MessageChannel, PaperworkItem, PaperworkState, TaskStage } from "../../types";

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
  }>;
}
