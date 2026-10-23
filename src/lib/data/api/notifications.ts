import type { Notification } from "../../types";

export interface NotificationsAPI {
  /** Newest first, capped at 50. */
  listNotifications(studentEmail: string): Promise<Notification[]>;
  /** Marks every unread notification for this student read. */
  markNotificationsRead(studentEmail: string): Promise<void>;
}
