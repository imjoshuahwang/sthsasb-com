import type { DataAPI } from "../api";
import { NotFoundError } from "../core";
import { AuditRow, TaskRow, MessageRow, PaperworkRow, auditFromRow, taskFromRow, messageFromRow, paperworkFromRow } from "./rows";
import { client, logAudit } from "./helpers";
import { rejectionFromPgError } from "../errors";
import type { RosterDiff } from "../core/roster";

export const adminDb: Pick<
  DataAPI,
  "listAudit" | "listTasks" | "createTask" | "updateTaskStage" | "listMessages" | "sendMessage" | "listPaperwork" | "createPaperwork" | "updatePaperworkState" | "upsertRosterBatch"
> = {
  async listAudit(limit = 100) {
    const sb = client();
    const { data, error } = await sb.from("audit_log").select("*").order("at", { ascending: false }).limit(limit);
    if (error) throw new Error(`audit_log list failed: ${error.message}`);
    return (data ?? []).map((r) => auditFromRow(r as AuditRow));
  },

  async listTasks() {
    const { data, error } = await client().from("asb_tasks").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(`asb_tasks list failed: ${error.message}`);
    return (data ?? []).map((row) => taskFromRow(row as TaskRow));
  },
  async createTask(input) {
    const sb = client();
    const { data, error } = await sb.from("asb_tasks").insert({
      title: input.title, stage: input.stage, event: input.event, assignee: input.assignee, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`asb_tasks insert failed: ${error.message}`);
    const task = taskFromRow(data as TaskRow);
    await logAudit(sb, input.createdBy, "task.create", "task", task.id, `Assigned "${task.title}"${task.assignee ? ` to ${task.assignee}` : ""}`);
    return task;
  },
  async updateTaskStage(id, stage, actor) {
    const sb = client();
    const { data, error } = await sb.from("asb_tasks").update({ stage }).eq("id", id).select().single();
    if (error) {
      if (error.code === "PGRST116") throw new NotFoundError(`task ${id} not found`);
      throw new Error(`asb_tasks update failed: ${error.message}`);
    }
    const task = taskFromRow(data as TaskRow);
    await logAudit(sb, actor, "task.stage", "task", task.id, `Moved "${task.title}" to ${stage.replace("_", " ")}`);
    return task;
  },
  async listMessages(channel) {
    let query = client().from("asb_messages").select("*");
    if (channel) query = query.eq("channel", channel);
    const { data, error } = await query.order("created_at", { ascending: true });
    if (error) throw new Error(`asb_messages list failed: ${error.message}`);
    return (data ?? []).map((row) => messageFromRow(row as MessageRow));
  },
  async sendMessage(input) {
    const sb = client();
    const { data, error } = await sb.from("asb_messages").insert({
      channel: input.channel, body: input.body, author: input.author,
    }).select().single();
    if (error) throw new Error(`asb_messages insert failed: ${error.message}`);
    const message = messageFromRow(data as MessageRow);
    await logAudit(sb, input.author, "message.send", "message", message.id, `Message sent to ${message.channel}`);
    return message;
  },
  async listPaperwork() {
    const { data, error } = await client().from("paperwork_items").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(`paperwork_items list failed: ${error.message}`);
    return (data ?? []).map((row) => paperworkFromRow(row as PaperworkRow));
  },
  async createPaperwork(input) {
    const sb = client();
    const { data, error } = await sb.from("paperwork_items").insert({
      title: input.title, type: input.type, state: input.state, created_by: input.createdBy,
    }).select().single();
    if (error) throw new Error(`paperwork_items insert failed: ${error.message}`);
    const item = paperworkFromRow(data as PaperworkRow);
    await logAudit(sb, input.createdBy, "paperwork.create", "paperwork", item.id, `Filed ${item.type}: "${item.title}"`);
    return item;
  },
  async updatePaperworkState(id, state, actor) {
    const sb = client();
    const { data, error } = await sb.from("paperwork_items").update({ state }).eq("id", id).select().single();
    if (error) {
      if (error.code === "PGRST116") throw new NotFoundError(`paperwork item ${id} not found`);
      throw new Error(`paperwork_items update failed: ${error.message}`);
    }
    const item = paperworkFromRow(data as PaperworkRow);
    await logAudit(sb, actor, "paperwork.state", "paperwork", item.id, `Moved "${item.title}" to ${state.replaceAll("_", " ")}`);
    return item;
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
