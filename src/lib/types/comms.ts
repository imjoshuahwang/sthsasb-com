export type AnnouncementKind = "info" | "event" | "urgent";

export interface Announcement {
  id: string;
  body: string;
  /** ISO date (inclusive). null = runs until deleted. */
  activeUntil: string | null;
  createdBy: string;
  createdAt: string;
  kind: AnnouncementKind;
}

/** A staff note shown only on the recipient's Opportunities page. Unlike an
 * announcement, it is tied to one student and is retained as part of the
 * operational record for a removal or correction. */
export interface StudentMessage {
  id: string;
  studentEmail: string;
  body: string;
  author: string;
  createdAt: string;
  signupId: string | null;
}
