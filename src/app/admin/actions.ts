// Barrel: the admin actions live per domain; existing imports of
// "@/app/admin/actions" keep working. Deliberately NOT "use server" — each
// re-exported module declares it.
export type { ActionResult } from "@/lib/actions";
export {
  updateOpportunityAction, deleteOpportunityAction, archiveOpportunityAction,
} from "./opportunities/actions";
export {
  resolveTriageCardAction, listTriageHistoryAction, undoTriageDecisionAction, undoTriageFromAction,
  approveAllHoursRequestsAction, undoTriageBatchAction,
} from "./triage/actions";
export {
  createEventPlanAction, seedRoadmapAction, copyEventAction, updateSeriesAction, updateEventAction, deleteEventAction, archiveEventAction,
} from "./calendar/actions";
export type { EventPlanSummary } from "./calendar/actions";
export { createAnnouncementAction, deleteAnnouncementAction } from "./announcements-actions";
export { setStudentGradeAction } from "./students/grade-actions";
export { markCancellationsSeen } from "./cancellation-actions";
