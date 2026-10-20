import type { DataAPI } from "../index";
import { SEED_STAFF, SEED_STUDENTS, SEED_HOURS } from "../seed/roster";
import { NotFoundError } from "../core";
import { AuditRow, TaskRow, MessageRow, PaperworkRow, auditFromRow, taskFromRow, messageFromRow, paperworkFromRow } from "./rows";
import { client, logAudit, chunk } from "./helpers";

export const adminDb: Pick<
  DataAPI,
  "listAudit" | "listTasks" | "createTask" | "updateTaskStage" | "listMessages" | "sendMessage" | "listPaperwork" | "createPaperwork" | "updatePaperworkState" | "importRoster"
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
    let studentsImported = 0, studentsSkipped = 0;
    let staffImported = 0, staffSkipped = 0;
    let hoursImported = 0, hoursSkipped = 0;

    const allEmails = [...SEED_STUDENTS, ...SEED_STAFF].map(([email]) => email.trim().toLowerCase());
    const { data: existingRows, error: existingErr } = await sb
      .from("students").select("email").in("email", allEmails);
    if (existingErr) throw new Error(`students select failed: ${existingErr.message}`);
    const alreadyKnown = new Set((existingRows ?? []).map((r) => (r as { email: string }).email));

    for (const [rawEmail] of SEED_STUDENTS) {
      if (alreadyKnown.has(rawEmail.trim().toLowerCase())) studentsSkipped++; else studentsImported++;
    }
    for (const [rawEmail] of SEED_STAFF) {
      if (alreadyKnown.has(rawEmail.trim().toLowerCase())) staffSkipped++; else staffImported++;
    }

    // SEED_STUDENTS and SEED_STAFF have no overlapping or duplicate emails
    // (verified against the current roster data), so a single upsert per
    // batch never targets the same conflict key twice — Postgres rejects an
    // upsert that would.
    const directoryRows = [...SEED_STUDENTS, ...SEED_STAFF].map(([rawEmail, name]) => ({
      email: rawEmail.trim().toLowerCase(), name,
    }));
    for (const batch of chunk(directoryRows, 300)) {
      // Same best-effort contract as touchStudent above: a directory-sync
      // hiccup must not block the historical-hours import below.
      try {
        const { error } = await sb.from("students").upsert(batch, { onConflict: "email" });
        if (error) throw error;
      } catch {
        // non-critical
      }
    }

    const hoursRows = SEED_HOURS.map(([rawEmail, name, hours, activityTitle, isoDate], index) => ({
      student_email: rawEmail.trim().toLowerCase(), student_name: name, hours,
      opportunity_title: activityTitle, source: "admin_manual" as const, note: null,
      created_by: actor, created_at: new Date(isoDate).toISOString(),
      historical: true, historical_import_key: `hist_${index.toString(36).padStart(4, "0")}`,
    }));
    for (const batch of chunk(hoursRows, 300)) {
      const { data, error } = await sb.from("hours_entries")
        .upsert(batch, { onConflict: "historical_import_key", ignoreDuplicates: true })
        .select();
      if (error) throw new Error(`hours_entries historical upsert failed: ${error.message}`);
      // ignoreDuplicates means a skipped row is simply absent from the
      // returned array, not an error — same idempotency signal as before,
      // now counted per batch instead of per row.
      const inserted = data?.length ?? 0;
      hoursImported += inserted;
      hoursSkipped += batch.length - inserted;
    }

    await logAudit(sb, actor, "roster.import", "roster", "district-export-2026-08",
      `Imported ${studentsImported} students, ${staffImported} staff, ${hoursImported} historical hours entries ` +
      `(skipped ${studentsSkipped + staffSkipped} already-known people, ${hoursSkipped} already-imported hours rows)`);

    return { studentsImported, studentsSkipped, staffImported, staffSkipped, hoursImported, hoursSkipped };
  },
};
