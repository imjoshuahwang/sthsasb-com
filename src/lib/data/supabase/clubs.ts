import type { DataAPI } from "../api";
import { writeError } from "../errors";
import { NotFoundError, pacificToday } from "../core";
import { ClubRow, SafeClubRow, AnnouncementRow, StudentMessageRow, studentMessageFromRow, clubFromRow, safeClubFromRow, announcementFromRow } from "./rows";
import { client, logAudit } from "./helpers";

export const clubsDb: Pick<
  DataAPI,
  "submitClubForm" | "listClubForms" | "listClubsPublic" | "listAnnouncements" | "createAnnouncement" | "deleteAnnouncement" | "listStudentMessages" | "sendStudentMessage"
> = {
  async submitClubForm(input) {
    const sb = client();
    const { data, error } = await sb.from("club_submissions").insert({
      club_name: input.clubName, category: input.category, advisor1: input.advisor1, advisor2: input.advisor2 ?? null,
      president_name: input.presidentName, president_phone: input.presidentPhone,
      president_email: input.presidentEmail, club_email: input.clubEmail ?? null,
      social_handle: input.socialHandle ?? null, meeting_schedule: input.meetingSchedule,
      meeting_location: input.meetingLocation, submitted_by: input.submittedBy,
      school_year: input.schoolYear, review_status: "pending",
    }).select().single();
    if (error) {
      // Unique violation (23505) = the club_submissions_school_year_club_name
      // index (migration 0006) already has a row for this school_year +
      // lower(club_name) — the real guard behind the JS-level "did you mean
      // to update?" check in actions.ts, which only reads-then-checks and
      // can't by itself stop two concurrent submissions of the same new club
      // from both passing.
      if (error.code === "23505") {
        throw new Error(`"${input.clubName}" has already been filed for ${input.schoolYear}.`);
      }
      throw new Error(`club_submissions insert failed: ${error.message}`);
    }
    const c = clubFromRow(data as ClubRow);
    await logAudit(sb, input.submittedBy, "club.submit", "club", c.id, `Club form filed: ${c.clubName}`);
    return c;
  },

  async listClubForms() {
    const sb = client();
    const { data, error } = await sb.from("club_submissions").select("*").order("club_name", { ascending: true });
    if (error) throw new Error(`club_submissions list failed: ${error.message}`);
    return (data ?? []).map((r) => clubFromRow(r as ClubRow));
  },

  async listClubsPublic() {
    const sb = client();
    // P0: an unmoderated ("pending") or deferred submission must never reach
    // the public page — only what the ASB advisor has actually approved.
    const { data, error } = await sb
      .from("club_submissions")
      .select("id, club_name, category, advisor1, advisor2, president_name, social_handle, meeting_schedule, meeting_location, school_year")
      .eq("review_status", "approved")
      .order("club_name", { ascending: true });
    if (error) throw new Error(`club_submissions public list failed: ${error.message}`);
    return (data ?? []).map((r) => safeClubFromRow(r as SafeClubRow));
  },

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
