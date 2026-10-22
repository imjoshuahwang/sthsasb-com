import type { Database } from "./database.types";

type PublicSchema = Database["public"];
type Relation = keyof PublicSchema["Tables"] | keyof PublicSchema["Views"];
type Rpc = keyof PublicSchema["Functions"];

export const applicationRelations = [
  "accounts", "announcements", "app_settings", "audit_log",
  "club_submissions", "hours_entries", "hours_requests", "opportunities",
  "opportunity_events", "opportunity_series", "roster", "school_days", "signups",
  "student_messages", "students", "triage_decisions", "triage_history", "triage_snoozes", "v_student_totals",
] as const satisfies readonly Relation[];

export const applicationRpcs = ["active_signup_counts", "adjust_hours_bulk", "apply_series_schedule_reconciliation", "archive_event", "archive_opportunity", "cancel_signup", "delete_event", "delete_opportunity", "issue_reset_code", "leaderboard_students", "permanently_delete_student", "redeem_reset_code", "resolve_triage_credit_decision", "set_app_setting", "set_attendance_atomic", "set_attendance_bulk", "set_school_day", "signup_atomic", "undo_hours_batch", "undo_triage_credit_decision", "upsert_roster_batch"] as const satisfies readonly Rpc[];
