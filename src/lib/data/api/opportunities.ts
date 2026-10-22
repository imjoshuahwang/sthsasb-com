import type { Opportunity, OpportunityWithCounts } from "../../types";

export interface OpportunitiesAPI {
  listOpportunities(opts?: { includeHidden?: boolean }): Promise<OpportunityWithCounts[]>;
  getOpportunity(id: string): Promise<OpportunityWithCounts | null>;
  /** Creates ONE dated shift. `eventId` is optional here and only here: the
   *  legacy callers (admin quick-add, the Gatsby `create_event` action) know
   *  nothing about parent events, so an omitted eventId means "wrap this shift
   *  in its own single-shift event", exactly as migration 0013 did for the
   *  rows that predate the model. Passing one attaches the shift to an
   *  existing event instead. bonusHours defaults to 0. */
  createOpportunity(
    input: Omit<Opportunity, "id" | "createdAt" | "eventId" | "bonusHours">
      & { eventId?: string; seriesId?: string | null; bonusHours?: number },
  ): Promise<Opportunity>;
  /** Lowering capacity below the confirmed count is always a 409 DataRejection
   *  (GZ006). */
  updateOpportunity(
    id: string,
    patch: Partial<Opportunity>,
    actor: string,
  ): Promise<Opportunity>;
  /** Refused with a 409 DataRejection (GZ010) when the shift has attended signups
   *  or hours; the message carries the counts and says to archive instead. */
  deleteOpportunity(id: string, actor: string): Promise<void>;
  /** Hides the shift from the student board and closes it; history is kept. */
  archiveOpportunity(id: string, actor: string): Promise<void>;
}
