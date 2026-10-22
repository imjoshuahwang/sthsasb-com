import type { AsbMessage, AsbTask, PaperworkItem } from "../../types";
import type { DataAPI } from "../api";
import { NotFoundError } from "../core";
import { planRosterImport, seedStudentId, type RosterRecord } from "../core/roster";
import { allowedStudentDomain } from "../../auth";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "../seed/roster";
import { id, store, log } from "./store";

export const adminDb: Pick<DataAPI, "listAudit" | "listTasks" | "createTask" | "updateTaskStage" | "listMessages" | "sendMessage" | "listPaperwork" | "createPaperwork" | "updatePaperworkState" | "importRoster" | "upsertRosterBatch"> = {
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
    const staffImported = 0;
    let staffSkipped = 0;
    let hoursImported = 0, hoursSkipped = 0;

    const unknownHoursEmails = new Set<string>();
    let hoursSkippedUnknown = 0;

    const studentsBad: { email: string; reason: string }[] = [];
    for (const [rawEmail, name, rawId] of SEED_STUDENTS) {
      const email = rawEmail.trim().toLowerCase();
      const isNew = !s.roster.has(email);
      if (isNew) {
        const sid = seedStudentId(rawId);
        if ("reason" in sid) { studentsBad.push({ email, reason: sid.reason }); continue; }
        studentsImported++;
        const [first, ...rest] = name.trim().split(/\s+/);
        s.roster.set(email, {
          email, studentId: sid.id, firstName: first || email.split("@")[0],
          lastName: rest.join(" ") || "-", preferredName: null, gradeLevel: null,
          active: true, source: "manual", importBatch: null,
        });
      } else studentsSkipped++;
      s.importedPeople.set(email, name);
      if (!s.studentProfiles.has(email)) {
        s.studentProfiles.set(email, {
          email, gradeLevel: null, studentId: null, asbPeriod: null,
          officerScope: "none", officerRole: null,
        });
      }
    }

    // Staff are not on the roster (students.email references it), so they
    // are skipped explicitly rather than half-imported.
    for (const [rawEmail, name] of SEED_STAFF) {
      staffSkipped++;
      s.importedPeople.set(rawEmail.trim().toLowerCase(), name);
    }

    SEED_HOURS.forEach(([rawEmail, name, hours, activityTitle, isoDate], index) => {
      const email = rawEmail.trim().toLowerCase();
      if (!s.roster.has(email)) {
        hoursSkippedUnknown++;
        unknownHoursEmails.add(email);
        return;
      }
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

    return {
      studentsImported, studentsSkipped, staffImported, staffSkipped, hoursImported, hoursSkipped,
      hoursSkippedUnknown, unknownHoursEmails: [...unknownHoursEmails], studentsBad, errors: [],
    };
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
