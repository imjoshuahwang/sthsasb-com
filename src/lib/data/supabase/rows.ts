import type { Account, AccountStatus, Announcement, AsbMessage, AsbTask, AuditEvent, ClubReviewStatus, ClubSubmission, HoursEntry, HoursRequest, MessageChannel, Opportunity, OpportunityEvent, OpportunitySchedule, OpportunitySeries, OpportunityStatus, PaperworkItem, PaperworkState, Role, SafeClub, SignupState, StudentMessage, TaskStage } from "../../types";

// ---------------------------------------------------------------------------
// Row <-> domain type mapping (snake_case DB columns -> camelCase types)
// ---------------------------------------------------------------------------

export interface AccountRow {
  email: string; name: string; password_hash: string; role: Role | null;
  session_generation: number | null;
  status: AccountStatus | null; created_at: string; updated_at: string;
}

export interface StudentProfileRow {
  email: string; name: string | null; grade_level: number | null; student_id: string | null; asb_period: string | null;
  officer_scope: string | null; officer_role: string | null;
}

export function accountFromRow(r: AccountRow): Account {
  return {
    email: r.email, name: r.name, passwordHash: r.password_hash,
    // Rows written before the role column existed read back as null; the
    // live role is re-derived from the email anyway, so "student" is a safe
    // audit-trail placeholder rather than a grant of anything.
    role: r.role ?? "student",
    // Rows written before the column existed read back as null; treat them
    // as generation 1, matching the migration's `default 1` for new rows.
    sessionGeneration: r.session_generation ?? 1,
    status: r.status ?? "active",
    createdAt: r.created_at, updatedAt: r.updated_at,
  };
}

export interface OpportunityRow {
  id: string; title: string; description: string; location: string; category: string | null;
  starts_at: string; ends_at: string; capacity: number; hours_value: string | number;
  color: string; image_url: string | null; status: OpportunityStatus;
  publish_at: string | null; created_by: string; created_at: string;
  // Added by 0013, which deliberately leaves event_id NULLABLE so that
  // migration can be applied in any order relative to this deploy. The NOT NULL
  // constraint arrives separately in 0015, run after the code is live.
  //
  // So null is genuinely reachable here: between 0013 and the deploy, the older
  // code can insert rows without an event_id. The mapper falls back to the row's
  // own id, which is exactly what the backfill assigns anyway (a wrapper event
  // reuses the opportunity's uuid), so such a row still resolves to a real
  // parent event once 0015's adoption pass has run.
  event_id: string | null; series_id: string | null; bonus_hours: string | number | null;
  archived_at?: string | null;
}

export interface OpportunityEventRow {
  id: string; name: string; welcome_message: string; category: string | null;
  default_location: string; color: string; created_by: string; created_at: string;
  archived_at?: string | null;
}

export interface OpportunitySeriesRow {
  id: string; event_id: string; title: string; description: string; location: string;
  start_time: string; duration_minutes: number; capacity: number;
  hours_value: string | number; bonus_hours: string | number;
  schedule: OpportunitySchedule; created_by: string; created_at: string;
}

export interface SignupRow {
  id: string; opportunity_id: string; student_email: string; student_name: string;
  state: SignupState; attended: boolean | null; wants_reminder: boolean;
  created_at: string; state_changed_by: string | null; state_reason: string | null;
}

export interface HoursRow {
  id: string; student_email: string; student_name: string;
  signup_id: string | null; opportunity_id: string | null; opportunity_title: string | null;
  hours: string | number; source: HoursEntry["source"]; note: string | null;
  created_by: string; created_at: string;
  historical?: boolean | null;
  batch_id?: string | null; request_id?: string | null;
  voided_at?: string | null; voided_by?: string | null; void_reason?: string | null;
}

export interface HoursRequestRow {
  id: string; student_email: string; student_name: string; hours: string | number;
  justification: string; voucher_note: string | null; status: HoursRequest["status"];
  created_at: string; resolved_at: string | null; resolved_by: string | null;
}

export interface AuditRow {
  id: string; actor: string; action: string; entity: string; entity_id: string;
  detail: string; at: string;
}

export interface ClubRow {
  id: string; club_name: string; category: string; advisor1: string; advisor2: string | null;
  president_name: string; president_phone: string; president_email: string;
  club_email: string | null; social_handle: string | null; meeting_schedule: string;
  meeting_location: string; submitted_by: string; school_year: string; created_at: string;
  review_status: ClubReviewStatus | null; reviewed_by: string | null; reviewed_at: string | null;
}

// Only the columns the public /clubs page is allowed to see — selected
// explicitly in the query below, so president_phone/president_email/
// club_email never leave Postgres for that code path in the first place.
export interface SafeClubRow {
  id: string; club_name: string; category: string; advisor1: string; advisor2: string | null;
  president_name: string; social_handle: string | null;
  meeting_schedule: string; meeting_location: string; school_year: string;
}

export interface AnnouncementRow {
  id: string; body: string; active_until: string | null;
  created_by: string; created_at: string; kind: Announcement["kind"];
}

export interface StudentMessageRow {
  id: string; student_email: string; body: string; author: string; created_at: string;
  signup_id: string | null;
}

export function studentMessageFromRow(r: StudentMessageRow): StudentMessage {
  return {
    id: r.id, studentEmail: r.student_email, body: r.body, author: r.author,
    createdAt: r.created_at, signupId: r.signup_id,
  };
}

export interface TaskRow {
  id: string; title: string; stage: TaskStage; event: string | null; assignee: string | null;
  created_by: string; created_at: string;
}

export interface MessageRow {
  id: string; channel: MessageChannel; body: string; author: string; created_at: string;
}

export interface PaperworkRow {
  id: string; title: string; type: string; state: PaperworkState;
  created_by: string; created_at: string;
}

// Postgres `numeric` columns come back from PostgREST as strings (to avoid
// silent float precision loss) — always coerce before doing arithmetic.
export const num = (v: string | number): number => (typeof v === "number" ? v : parseFloat(v));

export function oppFromRow(r: OpportunityRow): Opportunity {
  return {
    id: r.id, title: r.title, description: r.description, location: r.location,
    category: r.category ?? "",
    startsAt: r.starts_at, endsAt: r.ends_at, capacity: r.capacity, hoursValue: num(r.hours_value),
    color: r.color, imageUrl: r.image_url, status: r.status, publishAt: r.publish_at,
    createdBy: r.created_by, createdAt: r.created_at,
    eventId: r.event_id ?? r.id,
    seriesId: r.series_id ?? null,
    bonusHours: r.bonus_hours == null ? 0 : num(r.bonus_hours),
    archivedAt: r.archived_at ?? null,
  };
}

export function eventFromRow(r: OpportunityEventRow): OpportunityEvent {
  return {
    id: r.id, name: r.name, welcomeMessage: r.welcome_message, category: r.category ?? "",
    defaultLocation: r.default_location, color: r.color,
    createdBy: r.created_by, createdAt: r.created_at,
    archivedAt: r.archived_at ?? null,
  };
}

export function seriesFromRow(r: OpportunitySeriesRow): OpportunitySeries {
  return {
    id: r.id, eventId: r.event_id,
    template: {
      title: r.title, description: r.description, location: r.location,
      startTime: r.start_time, durationMinutes: r.duration_minutes, capacity: r.capacity,
      hoursValue: num(r.hours_value), bonusHours: num(r.bonus_hours),
    },
    // jsonb comes back already parsed by PostgREST. Its shape is guaranteed
    // coarsely by opportunity_series_schedule_shape_check and precisely by the
    // Zod schema every writer here runs it through before it is stored.
    schedule: r.schedule,
    createdBy: r.created_by, createdAt: r.created_at,
  };
}

export function signupFromRow(r: SignupRow): import("../../types").Signup {
  return {
    id: r.id, opportunityId: r.opportunity_id, studentEmail: r.student_email,
    studentName: r.student_name, state: r.state, attended: r.attended,
    wantsReminder: r.wants_reminder, createdAt: r.created_at,
    stateChangedBy: r.state_changed_by, stateReason: r.state_reason,
  };
}

export function hoursFromRow(r: HoursRow): HoursEntry {
  return {
    id: r.id, studentEmail: r.student_email, studentName: r.student_name,
    signupId: r.signup_id, opportunityId: r.opportunity_id, opportunityTitle: r.opportunity_title,
    hours: num(r.hours), source: r.source, note: r.note, createdBy: r.created_by, createdAt: r.created_at,
    historical: r.historical ?? false,
    batchId: r.batch_id ?? null, requestId: r.request_id ?? null,
    voidedAt: r.voided_at ?? null, voidedBy: r.voided_by ?? null, voidReason: r.void_reason ?? null,
  };
}

export function hoursRequestFromRow(r: HoursRequestRow): HoursRequest {
  return {
    id: r.id, studentEmail: r.student_email, studentName: r.student_name,
    hours: num(r.hours), justification: r.justification, voucherNote: r.voucher_note,
    status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at, resolvedBy: r.resolved_by,
  };
}

export function auditFromRow(r: AuditRow): AuditEvent {
  return { id: r.id, actor: r.actor, action: r.action, entity: r.entity, entityId: r.entity_id, detail: r.detail, at: r.at };
}

export function clubFromRow(r: ClubRow): ClubSubmission {
  return {
    id: r.id, clubName: r.club_name, category: r.category, advisor1: r.advisor1, advisor2: r.advisor2,
    presidentName: r.president_name, presidentPhone: r.president_phone, presidentEmail: r.president_email,
    clubEmail: r.club_email, socialHandle: r.social_handle, meetingSchedule: r.meeting_schedule,
    meetingLocation: r.meeting_location, submittedBy: r.submitted_by, schoolYear: r.school_year,
    createdAt: r.created_at,
    reviewStatus: r.review_status ?? "pending",
    reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at,
  };
}

// Explicit allowlist, field by field — never spread a ClubRow/ClubSubmission
// and delete keys, so a future column added to club_submissions doesn't leak
// onto the public /clubs page by default.
export function safeClubFromRow(r: SafeClubRow): SafeClub {
  return {
    id: r.id, clubName: r.club_name, category: r.category, advisor1: r.advisor1, advisor2: r.advisor2,
    presidentName: r.president_name, socialHandle: r.social_handle,
    meetingSchedule: r.meeting_schedule, meetingLocation: r.meeting_location,
    schoolYear: r.school_year,
  };
}

export function announcementFromRow(r: AnnouncementRow): Announcement {
  return {
    id: r.id, body: r.body, activeUntil: r.active_until,
    createdBy: r.created_by, createdAt: r.created_at, kind: r.kind ?? "info",
  };
}

export function taskFromRow(r: TaskRow): AsbTask {
  return { id: r.id, title: r.title, stage: r.stage, event: r.event, assignee: r.assignee, createdBy: r.created_by, createdAt: r.created_at };
}

export function messageFromRow(r: MessageRow): AsbMessage {
  return { id: r.id, channel: r.channel, body: r.body, author: r.author, createdAt: r.created_at };
}

export function paperworkFromRow(r: PaperworkRow): PaperworkItem {
  return { id: r.id, title: r.title, type: r.type, state: r.state, createdBy: r.created_by, createdAt: r.created_at };
}

