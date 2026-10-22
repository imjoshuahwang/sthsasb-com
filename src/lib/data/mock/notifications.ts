import type { DataAPI } from "../api";
import type { Notification, NotificationKind } from "../../types";
import { id, store, type Store } from "./store";

/** Mirrors the inserts inside cancel_signup and resolve_triage_credit_decision (0042). */
export function pushNotification(s: Store, studentEmail: string, kind: NotificationKind, body: string): void {
  s.notifications.unshift({
    id: id(s, "nt"), studentEmail: studentEmail.trim().toLowerCase(), kind, body,
    readAt: null, createdAt: new Date().toISOString(),
  });
}

export const notificationsDb: Pick<DataAPI, "listNotifications" | "markNotificationsRead"> = {
  async listNotifications(studentEmail) {
    const email = studentEmail.trim().toLowerCase();
    return store().notifications
      .filter((n) => n.studentEmail === email)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 50);
  },
  async markNotificationsRead(studentEmail) {
    const email = studentEmail.trim().toLowerCase();
    const now = new Date().toISOString();
    for (const n of store().notifications) if (n.studentEmail === email && !n.readAt) n.readAt = now;
  },
};
