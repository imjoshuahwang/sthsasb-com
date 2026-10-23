export interface CalendarFeedAPI {
  /** Revokes the student's active feed token (if any) and stores the new hash. Only the
   *  SHA-256 is ever stored; the caller keeps the raw token for the one-time display. */
  issueCalendarToken(input: { email: string; tokenHash: Uint8Array; actor: string }): Promise<{ createdAt: string }>;
  /** The student a live (not revoked) token hash belongs to, or null. Null too when the roster row is inactive. */
  findCalendarTokenOwner(tokenHash: Uint8Array): Promise<string | null>;
  /** When the student's active feed link was made, or null when they have none. */
  getCalendarTokenInfo(email: string): Promise<{ createdAt: string } | null>;
}
