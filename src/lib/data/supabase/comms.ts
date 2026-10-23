import type { DataAPI } from "../api";
import { writeError } from "../errors";
import { NotFoundError, pacificToday } from "../core";
import { AnnouncementRow, StudentMessageRow, studentMessageFromRow, announcementFromRow } from "./rows";
import { client, logAudit } from "./helpers";

export const commsDb: Pick<
  DataAPI,
  "listAnnouncements" | "createAnnouncement" | "deleteAnnouncement" | "listStudentMessages" | "sendStudentMessage"
> = {
  async listAnnouncements(opts) {
    const sb = client();
    let q = sb.from("announcements").select("*");
    if (opts?.activeOnly) {
      // Pacific calendar date, not UTC — see pacificToday's doc comment in
      // mock.ts. UTC rolls to tomorrow 7-8 hours before the Pacific day
      // ends, which was expiring announcements a day early every evening.
      q = q.or(`active_until.is.null,active_until.gte.${pacificToday()}`);
    }
    const { data, error } = await q.order("created_at", { ascending: false });
    if (error) throw new Error(`announcements list failed: ${error.message}`);
    return (data ?? []).map((r) => announcementFromRow(r as AnnouncementRow));
  },

  async createAnnouncement({ body, activeUntil, createdBy, kind }) {
    const sb = client();
    const { data, error } = await sb.from("announcements")
      .insert({ body: body.trim(), active_until: activeUntil ?? null, created_by: createdBy, kind: kind ?? "info" })
      .select().single();
    if (error) throw new Error(`announcements insert failed: ${error.message}`);
    const a = announcementFromRow(data as AnnouncementRow);
    await logAudit(sb, createdBy, "announcement.create", "announcement", a.id, `Posted: ${a.body}`);
    return a;
  },

  async deleteAnnouncement(id, actor) {
    const sb = client();
    const { data, error } = await sb.from("announcements").delete().eq("id", id).select().maybeSingle();
    if (error) throw new Error(`announcements delete failed: ${error.message}`);
    if (!data) throw new NotFoundError(`announcement ${id} not found`);
    await logAudit(sb, actor, "announcement.delete", "announcement", id,
      `Removed: ${(data as AnnouncementRow).body}`);
  },

  async listStudentMessages(studentEmail) {
    const sb = client();
    const { data, error } = await sb.from("student_messages").select("*")
      .eq("student_email", studentEmail.trim().toLowerCase()).order("created_at", { ascending: false });
    if (error) throw new Error(`student_messages list failed: ${error.message}`);
    return (data ?? []).map((row) => studentMessageFromRow(row as StudentMessageRow));
  },

  async sendStudentMessage({ studentEmail, body, author, signupId }) {
    const sb = client();
    const { data, error } = await sb.from("student_messages").insert({
      student_email: studentEmail.trim().toLowerCase(), body: body.trim(), author, signup_id: signupId ?? null,
    }).select().single();
    if (error) throw writeError("student message insert", error);
    const message = studentMessageFromRow(data as StudentMessageRow);
    await logAudit(sb, author, "student.message", "student", message.studentEmail,
      `Sent note to ${message.studentEmail}`);
    return message;
  },

};
