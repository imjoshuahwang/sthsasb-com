export interface HoursEntry {
  id: string;
  studentEmail: string;
  studentName: string;
  signupId?: string | null; // set when created by attendance confirmation
  opportunityId?: string | null;
  opportunityTitle?: string | null;
  hours: number;
  source: "attendance" | "admin_manual" | "gatsby";
  note?: string | null;
  createdBy: string;
  createdAt: string;
  /** True only for rows created by the one-time real-roster import (see
   *  the historical import, triggered from /admin/import) rather than earned live
   *  in the app. createdAt already holds the real historical date from the
   *  district export — this flag is what tells the UI to badge the entry as
   *  historical instead of rendering it like a fresh one. Absent/false on
   *  every entry earned the normal way. */
  historical?: boolean;
  /** Ledger links (migration 0029). A voided entry is excluded from every total and list. */
  batchId?: string | null;
  requestId?: string | null;
  voidedAt?: string | null;
  voidedBy?: string | null;
  voidReason?: string | null;
}

export interface AuditEvent {
  id: string;
  actor: string;
  action: string; // "opportunity.update", "signup.remove", "hours.adjust", ...
  entity: string;
  entityId: string;
  detail: string; // plain-language description of what changed
  at: string;
}
