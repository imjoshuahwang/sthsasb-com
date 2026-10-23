import type { GradeLevel, HoursEntry } from "@/lib/types";

/**
 * The server-normalized record shared by the hours roster and its expandable
 * detail slot. Keeping this contract separate lets discovery UI evolve without
 * taking ownership of the adjustment workflow.
 */
export type StudentHoursRow = {
  email: string;
  /** Raw roster name — what an adjustment is recorded against. */
  name: string;
  /** Public-facing casing. Display only. */
  displayLabel: string;
  gradeLevel: GradeLevel | null;
  /** False for staff/admin accounts. */
  isStudent: boolean;
  /** Permission slip on file for the current school year. */
  slipOnFile: boolean;
  total: number;
  entries: HoursEntry[];
};
