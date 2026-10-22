import type { AsbMessage, AsbTask, PaperworkItem } from "../../types";
import type { DataAPI } from "../api";
import { NotFoundError } from "../core";
import { planRosterImport, type RosterRecord } from "../core/roster";
import { allowedStudentDomain } from "../../auth";
import { id, store, log } from "./store";

export const adminDb: Pick<DataAPI, "listAudit" | "listTasks" | "createTask" | "updateTaskStage" | "listMessages" | "sendMessage" | "listPaperwork" | "createPaperwork" | "updatePaperworkState" | "upsertRosterBatch"> = {
  async listAudit(limit = 100) {
    return store().audit.slice(0, limit);
  },

  async listTasks() {
    return [...store().tasks].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async createTask(input) {
    const s = store();
    const task: AsbTask = { ...input, id: id(s, "task"), createdAt: new Date().toISOString() };
    s.tasks.unshift(task);
    log(s, input.createdBy, "task.create", "task", task.id, `Assigned "${task.title}"${task.assignee ? ` to ${task.assignee}` : ""}`);
    return task;
  },
  async updateTaskStage(taskId, stage, actor) {
    const s = store();
    const task = s.tasks.find((item) => item.id === taskId);
    if (!task) throw new NotFoundError(`task ${taskId} not found`);
    task.stage = stage;
    log(s, actor, "task.stage", "task", task.id, `Moved "${task.title}" to ${stage.replace("_", " ")}`);
    return task;
  },
  async listMessages(channel) {
    return store().messages.filter((message) => !channel || message.channel === channel)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  async sendMessage(input) {
    const s = store();
    const message: AsbMessage = { ...input, id: id(s, "msg"), createdAt: new Date().toISOString() };
    s.messages.push(message);
    log(s, input.author, "message.send", "message", message.id, `Message sent to ${message.channel}`);
    return message;
  },
  async listPaperwork() {
    return [...store().paperwork].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async createPaperwork(input) {
    const s = store();
    const item: PaperworkItem = { ...input, id: id(s, "paper"), createdAt: new Date().toISOString() };
    s.paperwork.unshift(item);
    log(s, input.createdBy, "paperwork.create", "paperwork", item.id, `Filed ${item.type}: "${item.title}"`);
    return item;
  },
  async updatePaperworkState(itemId, state, actor) {
    const s = store();
    const item = s.paperwork.find((entry) => entry.id === itemId);
    if (!item) throw new NotFoundError(`paperwork item ${itemId} not found`);
    item.state = state;
    log(s, actor, "paperwork.state", "paperwork", item.id, `Moved "${item.title}" to ${state.replaceAll("_", " ")}`);
    return item;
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
