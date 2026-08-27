// The single data interface for sthsasb.com. Server-side only.
// Agent B: implement SupabaseDataAPI with this exact interface and switch the
// `db` export on process.env.DATA_BACKEND === "supabase". Do not change shapes.

import type {
  Announcement, AsbMessage, AsbTask, AuditEvent, ClubSubmission, GradeLevel,
  HoursEntry, Leaderboard, MessageChannel, Opportunity, OpportunityWithCounts,
  PaperworkItem, PaperworkState, ResolvedSignup, StudentSummary, TaskStage,
  TriageCard,
} from "../types";
import { mockDb } from "./mock";
import { supabaseDb } from "./supabase";

export interface DataAPI {
  listOpportunities(opts?: { includeHidden?: boolean }): Promise<OpportunityWithCounts[]>;
  getOpportunity(id: string): Promise<OpportunityWithCounts | null>;
  createOpportunity(input: Omit<Opportunity, "id" | "createdAt">): Promise<Opportunity>;
  updateOpportunity(id: string, patch: Partial<Opportunity>, actor: string): Promise<Opportunity>;
  deleteOpportunity(id: string, actor: string): Promise<void>;

  signUp(input: {
    opportunityId: string; studentEmail: string; studentName: string; wantsReminder?: boolean;
  }): Promise<ResolvedSignup>;
  cancelSignup(input: { signupId: string; actor: string; asAdmin?: boolean; reason?: string }): Promise<void>;
  listSignups(opportunityId: string): Promise<ResolvedSignup[]>;
  listSignupsForStudent(studentEmail: string): Promise<(ResolvedSignup & { opportunity: Opportunity })[]>;
  setAttendance(input: { signupId: string; attended: boolean; actor: string }): Promise<void>;

  getHours(studentEmail: string): Promise<{ entries: HoursEntry[]; total: number }>;
  /** Every known person (from signups AND hours entries) with their total.
   *  Includes staff — callers that rank people must filter with isStudentEmail. */
  listStudents(): Promise<StudentSummary[]>;
  setStudentGrade(input: {
    email: string; name: string; gradeLevel: GradeLevel | null; actor: string;
  }): Promise<void>;
  adjustHours(input: {
    studentEmail: string; studentName: string; hours: number; note?: string; actor: string;
    source?: HoursEntry["source"];
  }): Promise<HoursEntry>;
  leaderboard(): Promise<Leaderboard>;

  submitClubForm(
    input: Omit<ClubSubmission, "id" | "createdAt" | "reviewStatus" | "reviewedBy" | "reviewedAt">,
  ): Promise<ClubSubmission>;
  listClubForms(): Promise<ClubSubmission[]>;

  /** Announcements feed the daily slide deck; activeOnly drops expired ones. */
  listAnnouncements(opts?: { activeOnly?: boolean }): Promise<Announcement[]>;
  createAnnouncement(input: {
    body: string; activeUntil?: string | null; createdBy: string;
  }): Promise<Announcement>;
  deleteAnnouncement(id: string, actor: string): Promise<void>;

  /** The Gatsby triage deck: every decision waiting on an adult, newest need first. */
  listTriageCards(): Promise<TriageCard[]>;
  resolveTriageCard(input: {
    cardId: string; decision: "yes" | "no"; actor: string;
  }): Promise<{ ok: boolean; message: string }>;

  listAudit(limit?: number): Promise<AuditEvent[]>;

  listTasks(): Promise<AsbTask[]>;
  createTask(input: Omit<AsbTask, "id" | "createdAt">): Promise<AsbTask>;
  updateTaskStage(id: string, stage: TaskStage, actor: string): Promise<AsbTask>;
  listMessages(channel?: MessageChannel): Promise<AsbMessage[]>;
  sendMessage(input: Omit<AsbMessage, "id" | "createdAt">): Promise<AsbMessage>;
  listPaperwork(): Promise<PaperworkItem[]>;
  createPaperwork(input: Omit<PaperworkItem, "id" | "createdAt">): Promise<PaperworkItem>;
  updatePaperworkState(id: string, state: PaperworkState, actor: string): Promise<PaperworkItem>;
}

export const db: DataAPI = process.env.DATA_BACKEND === "supabase" ? supabaseDb : mockDb;

export { displayName } from "../students";
