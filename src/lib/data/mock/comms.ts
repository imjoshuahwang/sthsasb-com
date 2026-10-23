import type { Announcement, StudentMessage } from "../../types";
import type { DataAPI } from "../api";
import { NotFoundError, pacificToday } from "../core";
import { id, store, log } from "./store";
import { assertRostered } from "./helpers";

export const commsDb: Pick<DataAPI, "listAnnouncements" | "createAnnouncement" | "deleteAnnouncement" | "listStudentMessages" | "sendStudentMessage"> = {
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
