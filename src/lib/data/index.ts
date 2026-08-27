// The single data interface for sthsasb.com. Server-side only.
// Agent B: implement SupabaseDataAPI with this exact interface and switch the
// `db` export on process.env.DATA_BACKEND === "supabase". Do not change shapes.

import type {
  AsbMessage, AsbTask, AuditEvent, ClubSubmission, HoursEntry, Leaderboard,
  MessageChannel, Opportunity, OpportunityWithCounts, PaperworkItem,
  PaperworkState, ResolvedSignup, TaskStage,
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
  /** Every known student (from signups AND hours entries) with their total. */
  listStudents(): Promise<{ email: string; name: string; totalHours: number }[]>;
  adjustHours(input: {
    studentEmail: string; studentName: string; hours: number; note?: string; actor: string;
    source?: HoursEntry["source"];
  }): Promise<HoursEntry>;
  leaderboard(): Promise<Leaderboard>;

  submitClubForm(input: Omit<ClubSubmission, "id" | "createdAt">): Promise<ClubSubmission>;
  listClubForms(): Promise<ClubSubmission[]>;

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

/** "Joshua Hwang" -> "Joshua H." — the only form a name takes on any public surface. */
export function displayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}
