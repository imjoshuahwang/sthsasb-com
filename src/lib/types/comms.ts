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

export type NotificationKind = "promoted" | "hours_approved" | "hours_denied";

/** A short in-app note for one student (#155). Written in the same transaction
 * as the event it reports; no email, no push. */
export interface Notification {
  id: string;
  studentEmail: string;
  kind: NotificationKind;
  body: string;
  readAt: string | null;
  createdAt: string;
}

/** One line of the "Since you were last here" card (#197). */
export type RecapKind = "hours" | "requests" | "shifts" | "events";
export interface RecapLine { kind: RecapKind; count: number; text: string }
/** `since` is the student's last_seen_at; null (first ever visit) always comes with no lines. */
export interface Recap { since: string | null; lines: RecapLine[] }
