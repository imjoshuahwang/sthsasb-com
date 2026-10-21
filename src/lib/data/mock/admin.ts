import type { AsbMessage, AsbTask, PaperworkItem } from "../../types";
import type { DataAPI } from "../index";
import { NotFoundError } from "../core";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "../seed/roster";
import { id, store, log } from "./store";

export const adminDb: Pick<DataAPI, "listAudit" | "listTasks" | "createTask" | "updateTaskStage" | "listMessages" | "sendMessage" | "listPaperwork" | "createPaperwork" | "updatePaperworkState" | "importRoster"> = {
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

  // -------------------------------------------------------------------------
  // Real roster import (src/lib/data/seed/roster.ts) — manually triggered
  // from /admin/import, never automatic. Every step is keyed by email (or a
  // deterministic historical-hours id), so running this twice never
  // duplicates a person or an hours entry.
  // -------------------------------------------------------------------------
  async importRoster(actor) {
    // The roster seed is real students; a public preview must never load it.
    if (process.env.VERCEL_ENV === "preview") {
      throw new Error("importRoster is refused on a Vercel preview (VERCEL_ENV=preview): the real roster must not load into a public demo.");
    }
    const s = store();
    let studentsImported = 0, studentsSkipped = 0;
    let staffImported = 0, staffSkipped = 0;
    let hoursImported = 0, hoursSkipped = 0;

    for (const [rawEmail, name] of SEED_STUDENTS) {
      const email = rawEmail.trim().toLowerCase();
      const isNew = !s.importedPeople.has(email);
      if (isNew) studentsImported++; else studentsSkipped++;
      s.importedPeople.set(email, name);
      // Real registration data (grade, student ID, ...) always wins — only
      // fill in a bare profile (so the student shows up at all pre-signup)
      // when nothing is on file yet. Never stomp a real registration with
      // the nulls this import inherently has.
      if (!s.studentProfiles.has(email)) {
        s.studentProfiles.set(email, {
          email, gradeLevel: null, studentId: null, asbPeriod: null,
          officerScope: "none", officerRole: null,
        });
      }
    }

    for (const [rawEmail, name] of SEED_STAFF) {
      const email = rawEmail.trim().toLowerCase();
      const isNew = !s.importedPeople.has(email);
      if (isNew) staffImported++; else staffSkipped++;
      s.importedPeople.set(email, name);
    }

    SEED_HOURS.forEach(([rawEmail, name, hours, activityTitle, isoDate], index) => {
      const email = rawEmail.trim().toLowerCase();
      // Deterministic id (not the seq-based `id()` counter) so a second
      // import run can recognize — and skip — a row it already created.
      const historicalId = `hr_hist_${index.toString(36).padStart(4, "0")}`;
      if (s.hours.some((h) => h.id === historicalId)) {
        hoursSkipped++;
        return;
      }
      s.hours.push({
        id: historicalId, studentEmail: email, studentName: name,
        opportunityTitle: activityTitle, hours, source: "admin_manual",
        note: null, createdBy: actor, createdAt: new Date(isoDate).toISOString(),
        historical: true,
      });
      hoursImported++;
    });

    log(s, actor, "roster.import", "roster", "district-export-2026-08",
      `Imported ${studentsImported} students, ${staffImported} staff, ${hoursImported} historical hours entries ` +
      `(skipped ${studentsSkipped + staffSkipped} already-known people, ${hoursSkipped} already-imported hours rows)`);

    return { studentsImported, studentsSkipped, staffImported, staffSkipped, hoursImported, hoursSkipped };
  },
};
