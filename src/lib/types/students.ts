import type { AccountStatus } from "./accounts";

// Grade level is the only grouping the leaderboard uses. Anything else
// (advisory group, committee, "the poster crew") is an admin-side breakdown,
// never a public standing.
export type GradeLevel = 9 | 10 | 11 | 12;
export const GRADE_LEVELS: GradeLevel[] = [9, 10, 11, 12];
export const GRADE_LABELS: Record<GradeLevel, string> = {
  9: "Freshmen",
  10: "Sophomores",
  11: "Juniors",
  12: "Seniors",
};

// Class officers (one group of 5 per grade) and the exec board (one group of
// 5, school-wide) share 4 of their 5 role names — only the 5th differs
// ("publicist" for a class, "event_coordinator" for exec board) — so one
// union covers both instead of two near-duplicate enums.
export const OFFICER_ROLES = [
  "president", "vice_president", "secretary", "publicist", "treasurer", "event_coordinator",
] as const;
export type OfficerRole = (typeof OFFICER_ROLES)[number];
export const CLASS_OFFICER_ROLES: OfficerRole[] = ["president", "vice_president", "secretary", "publicist", "treasurer"];
export const EXEC_BOARD_ROLES: OfficerRole[] = ["president", "vice_president", "treasurer", "secretary", "event_coordinator"];
export const OFFICER_ROLE_LABELS: Record<OfficerRole, string> = {
  president: "President",
  vice_president: "Vice President",
  secretary: "Secretary",
  publicist: "Publicist",
  treasurer: "Treasurer",
  event_coordinator: "Event Coordinator",
};

/** "none" = regular ASB student. "class" = one of the 5 officer seats for
 *  their own grade (see CLASS_OFFICER_ROLES). "exec_board" = one of the 5
 *  school-wide exec board seats (see EXEC_BOARD_ROLES) — grade-independent. */
export type OfficerScope = "none" | "class" | "exec_board";

/**
 * Per-student profile info collected at registration, beyond the bare
 * credential (Account). Keyed by email, one row per student — see
 * lib/data/mock.ts (Store.studentProfiles) and the `students` table in
 * supabase.ts for the two backends that implement this.
 */
export interface StudentProfile {
  email: string;
  gradeLevel: GradeLevel | null;
  studentId: string | null;
  /** Free text, e.g. "Period 4" — the district's bell schedule isn't fixed
   *  enough (zero period, block days) to force into a closed enum. */
  asbPeriod: string | null;
  officerScope: OfficerScope;
  /** Null when officerScope is "none"; otherwise one of CLASS_OFFICER_ROLES
   *  or EXEC_BOARD_ROLES depending on officerScope. */
  officerRole: OfficerRole | null;
}

export interface StudentSummary {
  email: string;
  name: string;
  totalHours: number;
  gradeLevel: GradeLevel | null;
  studentId?: string | null;
  asbPeriod?: string | null;
  officerScope?: OfficerScope;
  officerRole?: OfficerRole | null;
  /** "none" means nobody has registered an account for this email yet — a
   *  roster-import-only or hours-only row. Deactivate/delete only apply to
   *  the other three states. */
  accountStatus?: AccountStatus | "none";
}

export interface ClassStanding {
  grade: GradeLevel;
  label: string;
  studentCount: number; // students in that grade with any hours
  totalHours: number;
  averageHours: number; // totalHours / studentCount, 1dp
}

export interface Leaderboard {
  topEarner: { displayName: string; hours: number } | null;
  classAverage: number; // mean total across students with any hours
  top: { displayName: string; hours: number }[]; // top 5
  /** Grade-level standings, best average first. Students only. */
  classStandings: ClassStanding[];
  topClass: ClassStanding | null;
  /** Students with hours but no grade on file — admin-only surface. */
  ungraded: { displayName: string; hours: number }[];
  /** Non-student, non-admin accounts excluded from student rankings. */
  excludedNonStudents: number;
  /** Students with a grade on file, out of every student on the roster. Class
   *  standings only cover the graded ones, so the UI can say how much of the
   *  school the standings actually represent instead of implying all of it. */
  gradedStudents: number;
  studentCount: number;
  /** Every earning student's total, highest first, with no identity attached.
   *  Safe to cache publicly; a student's own rank is the count above their own
   *  total, so it always agrees with the board. */
  earnerHours: number[];
  /** The staff side of the same board — teachers ranked among themselves.
   *  Separate fields, never merged into the student numbers above: staff hold
   *  ~90% of all logged hours, so one combined list is a list of teachers. */
  staff: StaffBoard;
}

/** Mirror of the student side: same shape, same `First L.` rendering. */
export interface StaffBoard {
  topEarner: { displayName: string; hours: number } | null;
  averageHours: number; // mean total across staff with any hours
  top: { displayName: string; hours: number }[]; // top 5
  /** Staff accounts with any hours — admin-only, it is a headcount. */
  earnerCount: number;
}
