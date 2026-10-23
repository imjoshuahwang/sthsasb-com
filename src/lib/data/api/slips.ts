export interface SlipsAPI {
  /** True when this student's permission slip is on file for the current school year. */
  getSlipStatus(email: string): Promise<boolean>;
  /** Emails (lowercase) of every rostered student with a slip on file this year. */
  listSlipEmails(): Promise<string[]>;
  /** Marks one rostered student's slip received (true) or not (false). 422 when not on the roster. */
  setSlip(input: { email: string; onFile: boolean; actor: string }): Promise<void>;
  /** Same for many students at once. Unknown emails are skipped; `updated` counts rostered ones. */
  setSlipMany(input: { emails: string[]; onFile: boolean; actor: string }): Promise<{ updated: number }>;
}
