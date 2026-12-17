import type { Database } from "./database.types";

type PublicSchema = Database["public"];
type Relation = keyof PublicSchema["Tables"] | keyof PublicSchema["Views"];
type Rpc = keyof PublicSchema["Functions"];

// Keep the shift note in the generated column contract for both the stored
// occurrence and the series template that stamps later occurrences.
export const shiftDetailsColumns = ["details"] as const satisfies readonly (keyof PublicSchema["Tables"]["opportunities"]["Row"] & keyof PublicSchema["Tables"]["opportunity_series"]["Row"])[];

export const applicationRelations = [
  "accounts", "announcements", "app_settings", "asb_table_members", "asb_tables", "audit_log", "calendar_tokens",
  "crew_members", "crew_practices", "crews", "hours_entries", "hours_requests", "lta_records",
  "lta_rota", "lta_skip_dates", "notifications", "opportunities",
  "opportunity_events", "opportunity_series", "roster", "school_days", "signups",
  "student_messages", "students", "triage_decisions", "triage_history", "triage_snoozes", "v_student_totals",
] as const satisfies readonly Relation[];

export const applicationRpcs = ["active_signup_counts", "add_asb_table_member", "add_crew_members", "adjust_hours_bulk", "apply_series_schedule_reconciliation", "archive_event", "archive_opportunity", "at_risk_period_hours", "cancel_signup", "change_account_email", "check_in_atomic", "clear_checkin_device", "create_asb_table", "create_crew", "create_crew_practice", "delete_asb_table", "delete_event", "delete_opportunity", "issue_calendar_token", "issue_reset_code", "leaderboard_students", "permanently_delete_student", "redeem_reset_code", "remove_asb_table_member", "remove_crew_members", "rename_asb_table", "resolve_triage_credit_decision", "set_app_setting", "set_attendance_bulk", "set_lta_rota", "set_lta_skip_date", "set_lta_status", "set_school_day", "set_signup_reflection", "signup_atomic", "swap_lta_rota", "undo_hours_batch", "undo_triage_credit_decision", "upsert_roster_batch", "upsert_student_profile"] as const satisfies readonly Rpc[];
