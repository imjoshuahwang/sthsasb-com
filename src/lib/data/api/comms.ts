import type { Announcement, StudentMessage } from "../../types";

export interface CommsAPI {
  /** Announcements feed the admin dashboard; activeOnly drops expired ones. */
  listAnnouncements(opts?: { activeOnly?: boolean }): Promise<Announcement[]>;
  createAnnouncement(input: {
    body: string; activeUntil?: string | null; createdBy: string; kind?: Announcement["kind"];
  }): Promise<Announcement>;
  deleteAnnouncement(id: string, actor: string): Promise<void>;
  /** Private staff-to-student notes, including the explanation attached to an
   * admin signup removal. These are read only by the recipient's own page. */
  listStudentMessages(studentEmail: string): Promise<StudentMessage[]>;
  sendStudentMessage(input: {
    studentEmail: string; body: string; author: string; signupId?: string | null;
  }): Promise<StudentMessage>;
}
