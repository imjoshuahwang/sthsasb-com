import type { EventPlan, OpportunityEvent, OpportunitySchedule, OpportunitySeries, SeriesEditScope, ShiftTemplate } from "../../types";

export interface SeriesAPI {
  /**
   * Edits a series through one of its occurrences, at the scope the organizer
   * chose:
   *   "occurrence" — only `opportunityId`; it is detached from the series
   *                  (seriesId cleared) so a later "all" edit cannot undo the
   *                  deliberate exception.
   *   "future"     — that occurrence and every later one; the series is split,
   *                  the earlier occurrences keep the old template.
   *   "series"     — every occurrence of the series, past ones included.
   * A schedule change (dates added or removed) is only meaningful at "future"
   * or "series" scope. Occurrences that already have signups are never
   * deleted silently: implementations cancel-and-report rather than dropping
   * a roster, and the returned plan reflects what actually happened.
   */
  updateSeries(input: {
    seriesId: string;
    opportunityId: string;
    scope: SeriesEditScope;
    template?: Partial<ShiftTemplate>;
    schedule?: OpportunitySchedule;
    actor: string;
  }): Promise<EventPlan>;
  updateEvent(
    eventId: string,
    patch: Partial<Omit<OpportunityEvent, "id" | "createdAt" | "createdBy">>,
    actor: string,
  ): Promise<OpportunityEvent>;
  /** Deletes the event, its series, and its shifts. Cascades to signups the
   *  same way deleteOpportunity already does. */
  deleteEvent(eventId: string, actor: string): Promise<void>;
  /** Hides the event and its shifts from the student board; history is kept. */
  archiveEvent(eventId: string, actor: string): Promise<void>;
  listSeries(eventId: string): Promise<OpportunitySeries[]>;
}
