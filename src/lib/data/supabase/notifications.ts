import type { DataAPI } from "../api";
import { client } from "./helpers";
import { NotificationRow, notificationFromRow } from "./rows";

export const notificationsDb: Pick<DataAPI, "listNotifications" | "markNotificationsRead"> = {
  async listNotifications(studentEmail) {
    const { data, error } = await client().from("notifications").select("*")
      .eq("student_email", studentEmail.trim().toLowerCase())
      .order("created_at", { ascending: false }).limit(50);
    if (error) throw new Error(`notifications list failed: ${error.message}`);
    return (data ?? []).map((row) => notificationFromRow(row as NotificationRow));
  },
  async markNotificationsRead(studentEmail) {
    const { error } = await client().from("notifications").update({ read_at: new Date().toISOString() })
      .eq("student_email", studentEmail.trim().toLowerCase()).is("read_at", null);
    if (error) throw new Error(`notifications mark read failed: ${error.message}`);
  },
};
