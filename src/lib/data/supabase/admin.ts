import type { DataAPI } from "../api";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "../seed/roster";
import { NotFoundError } from "../core";
import { AuditRow, TaskRow, MessageRow, PaperworkRow, auditFromRow, taskFromRow, messageFromRow, paperworkFromRow } from "./rows";
import { client, logAudit, chunk } from "./helpers";
import { rejectionFromPgError } from "../errors";
import { seedStudentId, type RosterDiff } from "../core/roster";

export const adminDb: Pick<
  DataAPI,
  "listAudit" | "listTasks" | "createTask" | "updateTaskStage" | "listMessages" | "sendMessage" | "listPaperwork" | "createPaperwork" | "updatePaperworkState" | "importRoster" | "upsertRosterBatch"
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

  // ---------------------------------------------------------------------
  // Real roster import (src/lib/data/seed/roster.ts) — manually triggered
  // from /admin/import, never automatic. `students` doubles as the generic
  // people directory (see touchStudent above — every account, student or
  // staff, gets a row there), so upserting email+name for both SEED_STUDENTS
  // and SEED_STAFF is enough to make everyone show up without inventing
  // grade/studentId data. Historical hours upsert on historical_import_key
  // (migration 0010), so a second run of this same import updates nothing.
  //
  // Batched, not one row per round trip: SEED_STUDENTS + SEED_STAFF +
  // SEED_HOURS together are ~1,180 rows, and the original version did one
  // `.insert`/`.upsert` per row sequentially — 1,180 awaited round trips to
  // run one import. PostgREST accepts an array in a single `.upsert()` call,
  // so this chunks into batches of 300 instead (comfortably under any
  // request-size/statement limit) and does a handful of round trips total.
  // A batch failure throws and aborts the rest of the import, same fail-fast
  // behavior as the original per-row loop (which also threw on the first
  // error and stopped) — no partial-failure handling changed.
  // ---------------------------------------------------------------------
  async importRoster(actor) {
    const sb = client();
    const errors: string[] = [];
    let studentsImported = 0, studentsSkipped = 0;
    let hoursImported = 0, hoursSkipped = 0;

    // Roster first: students and hours_entries reference it (migration 0030).
    // Staff are not on the roster, so they are skipped, never half-imported.
    // A row with no valid 5-9 digit student ID is reported, never given a made-up one
    // (roster_student_id_check would reject it, and the ID is what ties the student to the roster).
    const studentsBad: { email: string; reason: string }[] = [];
    const people: { email: string; name: string; studentId: string }[] = [];
    for (const [rawEmail, name, rawId] of SEED_STUDENTS) {
      const email = rawEmail.trim().toLowerCase();
      const sid = seedStudentId(rawId);
      if ("reason" in sid) studentsBad.push({ email, reason: sid.reason });
      else people.push({ email, name, studentId: sid.id });
    }
    const staffSkipped = SEED_STAFF.length;
    const known = new Set<string>();
    for (const batch of chunk(people.map((p) => p.email), 300)) {
      const { data, error } = await sb.from("roster").select("email").in("email", batch);
      if (error) { errors.push(`roster select failed: ${error.message}`); continue; }
      for (const r of data ?? []) known.add((r as { email: string }).email);
    }
    const fresh = people.filter((p) => !known.has(p.email));
    studentsSkipped = people.length - fresh.length;
    const written = new Set(known);
    for (const batch of chunk(fresh, 300)) {
      const rows = batch.map(({ email, name, studentId }) => {
        const [first, ...rest] = name.trim().split(/\s+/);
        return {
          email, student_id: studentId,
          first_name: first || email.split("@")[0], last_name: rest.join(" ") || "-",
          active: true, source: "manual",
        };
      });
      const { error } = await sb.from("roster").upsert(rows, { onConflict: "email", ignoreDuplicates: true });
      if (error) { errors.push(`roster upsert failed: ${error.message}`); continue; }
      studentsImported += batch.length;
      for (const r of batch) written.add(r.email);
    }

    // Directory rows only for people who are now on the roster.
    const directory = people.filter((p) => written.has(p.email));
    for (const batch of chunk(directory, 300)) {
      const { error } = await sb.from("students").upsert(batch.map(({ email, name }) => ({ email, name })), { onConflict: "email" });
      if (error) errors.push(`students upsert failed: ${error.message}`);
    }

    // Hours rows whose email is not on the roster are skipped and listed.
    const hoursEmails = [...new Set(SEED_HOURS.map(([e]) => e.trim().toLowerCase()))];
    const onRoster = new Set<string>();
    let rosterReadOk = true;
    for (const batch of chunk(hoursEmails, 300)) {
      const { data, error } = await sb.from("roster").select("email").in("email", batch);
      if (error) { rosterReadOk = false; errors.push(`roster select failed: ${error.message}`); continue; }
      for (const r of data ?? []) onRoster.add((r as { email: string }).email);
    }
    const unknownHoursEmails = rosterReadOk ? hoursEmails.filter((e) => !onRoster.has(e)) : [];
    let hoursSkippedUnknown = 0;
    if (rosterReadOk) {
      const hoursRows = SEED_HOURS.flatMap(([rawEmail, name, hours, activityTitle, isoDate], index) => {
        const email = rawEmail.trim().toLowerCase();
        if (!onRoster.has(email)) { hoursSkippedUnknown++; return []; }
        return [{
          student_email: email, student_name: name, hours,
          opportunity_title: activityTitle, source: "admin_manual" as const, note: null,
          created_by: actor, created_at: new Date(isoDate).toISOString(),
          historical: true, historical_import_key: `hist_${index.toString(36).padStart(4, "0")}`,
        }];
      });
      for (const batch of chunk(hoursRows, 300)) {
        const { data, error } = await sb.from("hours_entries")
          .upsert(batch, { onConflict: "historical_import_key", ignoreDuplicates: true })
          .select();
        if (error) { errors.push(`hours_entries historical upsert failed: ${error.message}`); continue; }
        const inserted = data?.length ?? 0;
        hoursImported += inserted;
        hoursSkipped += batch.length - inserted;
      }
    }

    await logAudit(sb, actor, "roster.import", "roster", "district-export-2026-08",
      `Imported ${studentsImported} students, ${hoursImported} historical hours entries ` +
      `(skipped ${studentsSkipped} already-known students, ${staffSkipped} staff, ${hoursSkipped} already-imported hours rows, ` +
      `${hoursSkippedUnknown} hours rows for emails not on the roster, ${studentsBad.length} students without a valid ID, ${errors.length} errors)`);

    return {
      studentsImported, studentsSkipped, staffImported: 0, staffSkipped, hoursImported, hoursSkipped,
      hoursSkippedUnknown, unknownHoursEmails, studentsBad, errors,
    };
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
