import type { EventPlan, OpportunityEvent, OpportunitySchedule, OpportunityStatus, OpportunityWithCounts, SchoolDate, ShiftTemplate } from "../../types";
import type { ShiftDayInput } from "../core/shift-day";

export interface EventsAPI {
  /** One event and one editable series per time slot, committed together. */
  createShiftDay(input: {
    event: Omit<OpportunityEvent, "id" | "createdAt">;
    template: ShiftTemplate;
    day: ShiftDayInput;
    status: OpportunityStatus;
    actor: string;
    eligibleGrades?: number[] | null;
  }): Promise<EventPlan>;
  // --- Parent events, series, and recurrence -------------------------------
  // An Opportunity is one dated shift; an OpportunityEvent is the plan that
  // owns it. Everything below operates on the plan. Nothing below changes the
  // meaning of `opportunityId` anywhere else in this interface — it is still
  // one dated occurrence, and still the signup target.

  /** Every event with its series and its dated shifts. `includeHidden` matches
   *  listOpportunities: false hides draft/scheduled/archived shifts from
   *  students, and an event whose shifts are all hidden is omitted. */
  listEventPlans(opts?: { includeHidden?: boolean }): Promise<EventPlan[]>;
  getEventPlan(eventId: string): Promise<EventPlan | null>;
  /** Just the named events, and nothing hanging off them. For callers that
   *  need an event's name or colour beside a shift they already have — the
   *  public board's grouping header, the Gatsby read routes — and would
   *  otherwise call listEventPlans and throw away every series, every sibling
   *  shift, and a bulk signup count to get at one string.
   *
   *  On this interface rather than only on the backend that needed it first:
   *  a narrow read that exists on one implementation has to be discovered at
   *  runtime by the caller, which means a rename silently degrades every
   *  caller back to the slow path with nothing failing. Declared here, the
   *  compiler enforces that both backends keep it. Unknown ids are skipped,
   *  so the result may be shorter than the input; order is not guaranteed. */
  getEventsByIds(ids: string[]): Promise<OpportunityEvent[]>;
  /** The event that owns a given shift, for the "back to the event" links on
   *  the occurrence page. Null only if the id is unknown. */
  getEventPlanForOpportunity(opportunityId: string): Promise<EventPlan | null>;
  /** Public occurrence-page data. Unlike the planner read above, this never
   * loads series or hidden shifts; event metadata is read only for multi-date
   * events. */
  getPublicOpportunityDetail(opportunityId: string): Promise<{
    opportunity: OpportunityWithCounts; event: OpportunityEvent | null; siblings: OpportunityWithCounts[];
  } | null>;
  /**
   * Creates the event, its optional series, and every generated occurrence in
   * ONE call. Atomic on purpose: a partial publish leaves students able to
   * sign up for a Tuesday of an event that does not exist, and the recovery is
   * manual. Implementations must expand the schedule through
   * src/lib/opportunities (never their own date math) so the planner preview
   * and the saved rows can never disagree, and must reject a schedule the Zod
   * schema rejects rather than silently truncating it.
   *
   * `series` omitted (or its schedule omitted) means a one-off event whose
   * shifts are exactly the `shifts` given. Explicit `shifts` are created in
   * addition to the expanded series occurrences.
   */
  createEventPlan(input: {
    event: Omit<OpportunityEvent, "id" | "createdAt">;
    series?: { template: ShiftTemplate; schedule: OpportunitySchedule } | null;
    shifts?: { startsAt: string; endsAt: string; template: ShiftTemplate }[];
    status: OpportunityStatus;
    publishAt?: string | null;
    imageUrl?: string | null;
    actor: string;
  }): Promise<EventPlan>;
  /**
   * Duplicates an event onto a new first date. Structure and RELATIVE timing
   * survive — every shift moves by the same whole-day delta between the
   * source's earliest date and `firstDate`, keeping a three-day event three
   * days long — and nothing else does: no signups, no attendance, no earned
   * hours, ever. The copy is created as a draft unless `status` says
   * otherwise, so nobody publishes a duplicate by accident.
   */
  copyEvent(input: {
    eventId: string;
    firstDate: SchoolDate;
    name?: string;
    status?: OpportunityStatus;
    actor: string;
  }): Promise<EventPlan>;
}
