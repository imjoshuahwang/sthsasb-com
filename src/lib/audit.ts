// The audit log is one table with an `action` string, which is right for
// storage and wrong for reading: "who changed a capacity" and "who gave
// somebody hours" are not the same question and should not be the same list.
// This maps actions onto the categories a person actually thinks in.

export type AuditKind = "opportunities" | "signups" | "attendance" | "hours" | "clubs" | "access" | "tasks";

export const AUDIT_CATEGORIES: { id: AuditKind; label: string; blurb: string }[] = [
  { id: "attendance", label: "Attendance", blurb: "Who was marked present or absent — the only thing that awards hours." },
  { id: "hours", label: "Hours", blurb: "Manual additions and corrections, with the note attached." },
  { id: "signups", label: "Signups", blurb: "Students joining, cancelling, or being removed with a reason." },
  { id: "opportunities", label: "Opportunities", blurb: "Shifts created, edited, opened, closed or deleted." },
  { id: "clubs", label: "Clubs", blurb: "Club information forms filed." },
  { id: "access", label: "Access", blurb: "Password resets approved or denied." },
  { id: "tasks", label: "Tasks", blurb: "Delegation: offered, accepted, declined, completed." },
];

export function auditCategory(action: string): AuditKind {
  if (action.startsWith("signup.attendance")) return "attendance";
  if (action.startsWith("hours.")) return "hours";
  if (action.startsWith("signup.")) return "signups";
  if (action.startsWith("opportunity.")) return "opportunities";
  if (action.startsWith("club.")) return "clubs";
  if (action.startsWith("reset.") || action.startsWith("access.")) return "access";
  if (action.startsWith("task.")) return "tasks";
  return "opportunities";
}

/** "opportunity.update" -> "Edited an opportunity" — the log reads as sentences, not as enum values. */
export const ACTION_LABEL: Record<string, string> = {
  "opportunity.create": "Created",
  "opportunity.update": "Edited",
  "opportunity.delete": "Deleted",
  "signup.create": "Signed up",
  "signup.cancel": "Cancelled",
  "signup.remove": "Removed",
  "signup.attendance": "Attendance",
  "hours.adjust": "Adjusted hours",
  "club.submit": "Club form filed",
  "reset.approve": "Reset approved",
  "reset.deny": "Reset denied",
  "task.create": "Task created",
  "task.respond": "Task answered",
  "task.complete": "Task completed",
};
