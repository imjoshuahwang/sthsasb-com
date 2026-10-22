import type { Announcement, ClubSubmission, SafeClub, StudentMessage } from "../../types";
import type { DataAPI } from "../api";
import { NotFoundError, pacificToday } from "../core";
import { id, store, log } from "./store";
import { assertRostered } from "./helpers";

export const clubsDb: Pick<DataAPI, "submitClubForm" | "listClubForms" | "listClubsPublic" | "listAnnouncements" | "createAnnouncement" | "deleteAnnouncement" | "listStudentMessages" | "sendStudentMessage"> = {
  async submitClubForm(input) {
    const s = store();
    // Same discipline as signUp above: check-then-write with no `await`
    // between them. actions.ts already does a read-then-write duplicate
    // check of its own (for the friendly "did you mean to update?" prompt),
    // but that check and this write happen in two separate calls with an
    // awaited round-trip in between — exactly the window where two
    // concurrent submissions of the same new club could both pass. This
    // synchronous re-check right before the write is the real guard.
    const dupe = s.clubs.some(
      (c) =>
        c.schoolYear === input.schoolYear &&
        c.clubName.trim().toLowerCase() === input.clubName.trim().toLowerCase(),
    );
    if (dupe) {
      throw new Error(`"${input.clubName}" has already been filed for ${input.schoolYear}.`);
    }
    const c: ClubSubmission = {
      ...input, id: id(s, "cl"), createdAt: new Date().toISOString(),
      reviewStatus: "pending", reviewedBy: null, reviewedAt: null,
    };
    s.clubs.push(c);
    log(s, input.submittedBy, "club.submit", "club", c.id, `Club form filed: ${c.clubName}`);
    return c;
  },
  async listClubForms() {
    const s = store();
    return [...s.clubs].sort((a, b) => a.clubName.localeCompare(b.clubName));
  },
  async listClubsPublic(): Promise<SafeClub[]> {
    const s = store();
    // Explicit allowlist, field by field — never spread ClubSubmission, so a
    // future field added there (another presidentSomething, say) doesn't
    // leak onto the public page by default.
    //
    // P0: an unmoderated ("pending") or deferred submission must never reach
    // the public page — only what the ASB advisor has actually approved.
    return [...s.clubs]
      .filter((c) => c.reviewStatus === "approved")
      .sort((a, b) => a.clubName.localeCompare(b.clubName))
      .map((c) => ({
        id: c.id,
        clubName: c.clubName,
        category: c.category,
        advisor1: c.advisor1,
        advisor2: c.advisor2 ?? null,
        presidentName: c.presidentName,
        socialHandle: c.socialHandle ?? null,
        meetingSchedule: c.meetingSchedule,
        meetingLocation: c.meetingLocation,
        schoolYear: c.schoolYear,
      }));
  },

  async listAnnouncements(opts) {
    const s = store();
    const today = pacificToday();
    return s.announcements
      .filter((a) => (opts?.activeOnly ? !a.activeUntil || a.activeUntil >= today : true))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async createAnnouncement({ body, activeUntil, createdBy, kind }) {
    const s = store();
    const a: Announcement = {
      id: id(s, "an"), body: body.trim(), activeUntil: activeUntil ?? null,
      createdBy, createdAt: new Date().toISOString(), kind: kind ?? "info",
    };
    s.announcements.push(a);
    log(s, createdBy, "announcement.create", "announcement", a.id, `Posted: ${a.body}`);
    return a;
  },
  async deleteAnnouncement(annId, actor) {
    const s = store();
    const a = s.announcements.find((x) => x.id === annId);
    if (!a) throw new NotFoundError(`announcement ${annId} not found`);
    s.announcements = s.announcements.filter((x) => x.id !== annId);
    log(s, actor, "announcement.delete", "announcement", annId, `Removed: ${a.body}`);
  },
  async listStudentMessages(studentEmail) {
    const normalized = studentEmail.trim().toLowerCase();
    return store().studentMessages
      .filter((message) => message.studentEmail === normalized)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async sendStudentMessage({ studentEmail, body, author, signupId }) {
    const s = store();
    assertRostered(s, studentEmail);
    const message: StudentMessage = {
      id: id(s, "sm"), studentEmail: studentEmail.trim().toLowerCase(), body: body.trim(), author,
      createdAt: new Date().toISOString(), signupId: signupId ?? null,
    };
    s.studentMessages.unshift(message);
    log(s, author, "student.message", "student", message.studentEmail, `Sent note to ${message.studentEmail}`);
    return message;
  },
};
