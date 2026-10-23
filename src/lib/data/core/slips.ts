// Permission-slip rules shared by the mock and Supabase backends (#178). Pure.
// A slip is "on file" iff roster.slip_school_year equals the current
// school_year setting, so it expires at rollover with no sweep. The database
// enforces the same rule in the signups BEFORE INSERT trigger (GZ012, 0043).

import { SEED_SETTINGS } from "./school-calendar-seed";
import { gzRejection } from "./signups";

/** The current school year from a raw school_year setting; the seed year when unset or malformed. */
export function currentSlipYear(setting: unknown): string {
  return typeof setting === "string" && /^\d{4}-\d{2}$/.test(setting) ? setting : SEED_SETTINGS.school_year;
}

export function slipOnFile(slipSchoolYear: string | null | undefined, currentYear: string): boolean {
  return !!slipSchoolYear && slipSchoolYear === currentYear;
}

export const SLIP_NOT_ROSTERED_MESSAGE = "That student isn't on the roster.";

/** Refuses a signup (GZ012) for a slip-required event when the student has none. */
export function assertSlipForSignup(requiresSlip: boolean | undefined, onFile: boolean): void {
  if (requiresSlip && !onFile) throw gzRejection("GZ012");
}
