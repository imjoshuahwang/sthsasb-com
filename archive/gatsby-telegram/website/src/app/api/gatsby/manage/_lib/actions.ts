// Shared schemas + handlers for every Gatsby management action.
//
// This is the single source of truth for both:
//   - the legacy discriminated-union endpoint (../route.ts), kept for the
//     external "Gatsby" bot / vault integration documented in
//     docs/gatsby-integration.md, and
//   - the 16 narrow per-action routes under ../<action>/route.ts, added so
//     an OpenAPI tool caller (Open WebUI) sees 16 distinctly-named tools
//     instead of one polymorphic "manage" tool with a big oneOf body.
//
// Neither surface duplicates business logic: both call the exact same
// `handler` functions here, which call the exact same `db.*` methods that
// existed before this file did. Nothing here changes what a valid request
// does — only how many HTTP paths can trigger it.
import { z } from "zod";
import { db } from "@/lib/data";
import { revalidatePublicLeaderboard, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { opportunityScheduleSchema, schoolDateSchema, shiftTemplateSchema } from "@/lib/opportunities";
import {
  DEFAULT_SHIFT_DURATION_MINUTES, DEFAULT_SHIFT_HOURS_VALUE, DEFAULT_SHIFT_LOCATION,
} from "@/lib/types";
import type { Opportunity } from "@/lib/types";

export const actor = "gatsby@sthsasb.com";

/** Thrown by a handler for an expected, user-facing 4xx failure. Anything
 * else a handler throws is treated as a 500 by the callers in ../route.ts
 * and ../<action>/route.ts. */
export class ActionError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The data layer (src/lib/data/mock.ts, supabase.ts) throws its own
 * `NotFoundError` when a write action's target row doesn't exist — each
 * backend defines that class separately, so it can't be caught with
 * `instanceof` here. Duck-type on `.name` instead and translate it into the
 * `ActionError` both route catch blocks already know how to turn into a 404,
 * so a bad id reaches the caller as 404 rather than a generic 500. */
function toActionError(error: unknown): unknown {
  if (error instanceof Error && error.name === "NotFoundError") {
    return new ActionError(404, error.message);
  }
  return error;
}

const stageEnum = z.enum(["backlog", "in_progress", "review", "completed"]);
const paperworkStateEnum = z.enum(["draft", "submitted", "under_review", "approved", "tabled", "rejected", "completed"]);

export const createEventSchema = z.object({
  title: z.string().min(1).max(160), description: z.string().max(4000).default(""),
  location: z.string().min(1).max(160), startsAt: z.string().datetime(), endsAt: z.string().datetime(),
  capacity: z.number().int().min(1).max(1000), hoursValue: z.number().min(0).max(24),
  status: z.enum(["draft", "scheduled", "open"]).default("draft"),
});
export async function createEvent(input: z.infer<typeof createEventSchema>) {
  if (new Date(input.endsAt) <= new Date(input.startsAt)) throw new ActionError(400, "end time must be after start time");
  const event = await db.createOpportunity({ ...input, category: "", startsAt: new Date(input.startsAt).toISOString(), endsAt: new Date(input.endsAt).toISOString(), color: "#2c3e50", imageUrl: null, publishAt: null, createdBy: actor });
  revalidatePublicOpportunities();
  return { event };
}

export const logHoursSchema = z.object({ studentEmail: z.string().email(), studentName: z.string().min(1).max(160), hours: z.number().finite().refine((value) => value !== 0), note: z.string().max(1000).optional() });
export async function logHours(input: z.infer<typeof logHoursSchema>) {
  const hours = await db.adjustHours({ studentEmail: input.studentEmail, studentName: input.studentName, hours: input.hours, note: input.note, source: "gatsby", actor });
  revalidatePublicLeaderboard();
  return { hours };
}

// Correction path (gap 4): amends an existing hours total with a signed
// compensating entry rather than silently editing history — the note is
// required so the audit log always shows who changed what and why.
export const adjustHoursSchema = z.object({ studentEmail: z.string().email(), studentName: z.string().min(1).max(160), hours: z.number().finite().refine((value) => value !== 0), note: z.string().min(1).max(1000) });
export async function adjustHours(input: z.infer<typeof adjustHoursSchema>) {
  const hours = await db.adjustHours({ studentEmail: input.studentEmail, studentName: input.studentName, hours: input.hours, note: input.note, source: "gatsby", actor });
  revalidatePublicLeaderboard();
  return { hours };
}

export const assignTaskSchema = z.object({ title: z.string().min(1).max(240), event: z.string().max(120).nullable().optional(), assignee: z.string().max(160).nullable().optional(), stage: stageEnum.default("backlog") });
export async function assignTask(input: z.infer<typeof assignTaskSchema>) {
  return { task: await db.createTask({ title: input.title, event: input.event ?? null, assignee: input.assignee ?? null, stage: input.stage, createdBy: actor }) };
}

export const moveTaskSchema = z.object({ id: z.string().min(1), stage: stageEnum });
export async function moveTask(input: z.infer<typeof moveTaskSchema>) {
  try {
    return { task: await db.updateTaskStage(input.id, input.stage, actor) };
  } catch (error) {
    throw toActionError(error);
  }
}

export const sendMessageSchema = z.object({ channel: z.enum(["mr-pham", "homecoming", "rallies", "fundraisers"]), body: z.string().min(1).max(4000) });
export async function sendMessage(input: z.infer<typeof sendMessageSchema>) {
  return { message: await db.sendMessage({ channel: input.channel, body: input.body, author: "Gatsby" }) };
}

export const filePaperworkSchema = z.object({ title: z.string().min(1).max(240), type: z.string().min(1).max(120), state: paperworkStateEnum.default("draft") });
export async function filePaperwork(input: z.infer<typeof filePaperworkSchema>) {
  return { paperwork: await db.createPaperwork({ title: input.title, type: input.type, state: input.state, createdBy: actor }) };
}

export const movePaperworkSchema = z.object({ id: z.string().min(1), state: paperworkStateEnum });
export async function movePaperwork(input: z.infer<typeof movePaperworkSchema>) {
  try {
    return { paperwork: await db.updatePaperworkState(input.id, input.state, actor) };
  } catch (error) {
    throw toActionError(error);
  }
}

export const updateOpportunitySchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).optional(), location: z.string().min(1).optional(), category: z.string().optional(),
  capacity: z.number().int().min(1).optional(), hoursValue: z.number().min(0).optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(), color: z.string().min(1).optional(),
});
export async function updateOpportunity(input: z.infer<typeof updateOpportunitySchema>) {
  const patch: Partial<Opportunity> = {};
  if (input.title !== undefined) patch.title = input.title;
  if (input.location !== undefined) patch.location = input.location;
  if (input.category !== undefined) patch.category = input.category;
  if (input.capacity !== undefined) patch.capacity = input.capacity;
  if (input.hoursValue !== undefined) patch.hoursValue = input.hoursValue;
  if (input.status !== undefined) patch.status = input.status;
  if (input.color !== undefined) patch.color = input.color;
  try {
    const opportunity = await db.updateOpportunity(input.id, patch, actor);
    revalidatePublicOpportunities();
    return { opportunity };
  } catch (error) {
    throw toActionError(error);
  }
}

export const deleteOpportunitySchema = z.object({ id: z.string().min(1) });
export async function deleteOpportunity(input: z.infer<typeof deleteOpportunitySchema>) {
  try {
    await db.deleteOpportunity(input.id, actor);
  } catch (error) {
    throw toActionError(error);
  }
  revalidatePublicOpportunities();
  return {};
}

export const cancelSignupSchema = z.object({ signupId: z.string().min(1), reason: z.string().max(500).optional() });
export async function cancelSignup(input: z.infer<typeof cancelSignupSchema>) {
  try {
    await db.cancelSignup({ signupId: input.signupId, actor, asAdmin: true, reason: input.reason });
  } catch (error) {
    throw toActionError(error);
  }
  revalidatePublicOpportunities();
  return {};
}

export const setAttendanceSchema = z.object({ signupId: z.string().min(1), attended: z.boolean() });
export async function setAttendance(input: z.infer<typeof setAttendanceSchema>) {
  try {
    await db.setAttendance({ signupId: input.signupId, attended: input.attended, actor });
  } catch (error) {
    throw toActionError(error);
  }
  revalidatePublicLeaderboard();
  return {};
}

export const setStudentProfileSchema = z.object({
  email: z.string().email(), name: z.string().min(1).max(160),
  gradeLevel: z.union([z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.null()]),
  studentId: z.string().max(60).nullable(), asbPeriod: z.string().max(60).nullable(),
  officerScope: z.enum(["none", "class", "exec_board"]),
  officerRole: z.enum(["president", "vice_president", "secretary", "publicist", "treasurer", "event_coordinator"]).nullable(),
});
export async function setStudentProfile(input: z.infer<typeof setStudentProfileSchema>) {
  // Same shape rule the registration wizard enforces (welcome/actions.ts):
  // "none" carries no role, anything else must carry one.
  if ((input.officerScope === "none") !== (input.officerRole === null)) {
    throw new ActionError(400, "officerRole must be null when officerScope is \"none\", and set otherwise");
  }
  await db.setStudentProfile({
    email: input.email, name: input.name, gradeLevel: input.gradeLevel, studentId: input.studentId,
    asbPeriod: input.asbPeriod, officerScope: input.officerScope, officerRole: input.officerRole, actor,
  });
  revalidatePublicLeaderboard();
  return {};
}

export const resolveTriageCardSchema = z.object({ cardId: z.string().min(1), decision: z.enum(["yes", "no", "remind_later"]) });
export async function resolveTriageCard(input: z.infer<typeof resolveTriageCardSchema>) {
  const result = await db.resolveTriageCard({ cardId: input.cardId, decision: input.decision, actor });
  if (!result.ok) throw new ActionError(400, result.message);
  revalidatePublicLeaderboard();
  return { message: result.message };
}

export const createAnnouncementSchema = z.object({
  body: z.string().min(1).max(280),
  activeUntil: z.string().nullable().optional(), kind: z.enum(["info", "event", "urgent"]).default("info"),
});
export async function createAnnouncement(input: z.infer<typeof createAnnouncementSchema>) {
  return { announcement: await db.createAnnouncement({ body: input.body, activeUntil: input.activeUntil ?? null, createdBy: actor, kind: input.kind }) };
}

export const deleteAnnouncementSchema = z.object({ id: z.string().min(1) });
export async function deleteAnnouncement(input: z.infer<typeof deleteAnnouncementSchema>) {
  try {
    await db.deleteAnnouncement(input.id, actor);
  } catch (error) {
    throw toActionError(error);
  }
  return {};
}

// --- Parent events, series, and recurrence ---------------------------------
//
// Everything below is ADDITIVE. `create_event` above is byte-for-byte the
// action it always was: one dated shift, created through db.createOpportunity
// with no eventId, which now means "wrap this shift in its own single-shift
// parent event". Same request fields in, same `{ event }` response out, same
// `event.id` to sign up against. Nothing here changes that path.
//
// The recurrence schemas are IMPORTED, never re-declared: opportunityScheduleSchema
// and shiftTemplateSchema come from src/lib/opportunities — the same module the
// admin planner preview and both data backends expand dates with — so a
// schedule this API accepts is exactly a schedule the expander understands.

const opportunityStatusEnum = z.enum(["draft", "scheduled", "open", "closed", "archived"]);
const seriesEditScopeEnum = z.enum(["occurrence", "future", "series"]);

/** The shared ShiftTemplate schema with school defaults filled in for the
 *  fields a chat-driven caller shouldn't have to spell out. Built by .extend()
 *  on the imported schema (never a fresh z.object) so the key set cannot drift
 *  from src/lib/opportunities — only the defaults differ. */
const gatsbyShiftTemplateSchema = shiftTemplateSchema.extend({
  description: shiftTemplateSchema.shape.description.default(""),
  location: shiftTemplateSchema.shape.location.default(DEFAULT_SHIFT_LOCATION),
  durationMinutes: shiftTemplateSchema.shape.durationMinutes.default(DEFAULT_SHIFT_DURATION_MINUTES),
  hoursValue: shiftTemplateSchema.shape.hoursValue.default(DEFAULT_SHIFT_HOURS_VALUE),
  bonusHours: shiftTemplateSchema.shape.bonusHours.default(0),
});

// Event identity is flattened to the top level to match every other action in
// this file (flat `{ action, ...fields }` bodies); the handler re-nests it into
// the `event` object db.createEventPlan expects.
export const createEventPlanSchema = z.object({
  name: z.string().min(1).max(160),
  welcomeMessage: z.string().max(4000).default(""),
  category: z.string().max(120).default(""),
  defaultLocation: z.string().min(1).max(160).default(DEFAULT_SHIFT_LOCATION),
  color: z.string().min(1).max(32).default("#2c3e50"),
  series: z.object({ template: gatsbyShiftTemplateSchema, schedule: opportunityScheduleSchema }).nullish(),
  shifts: z.array(z.object({
    startsAt: z.string().datetime(), endsAt: z.string().datetime(), template: gatsbyShiftTemplateSchema,
  })).optional(),
  status: opportunityStatusEnum.default("draft"),
  publishAt: z.string().datetime().nullish(),
  imageUrl: z.string().url().nullish(),
});
export async function createEventPlan(input: z.infer<typeof createEventPlanSchema>) {
  const shifts = input.shifts ?? [];
  if (!input.series && shifts.length === 0) {
    throw new ActionError(400, "give the event a repeating series, at least one explicit shift, or both");
  }
  for (const shift of shifts) {
    if (new Date(shift.endsAt) <= new Date(shift.startsAt)) {
      throw new ActionError(400, "end time must be after start time");
    }
  }
  const plan = await db.createEventPlan({
    event: {
      name: input.name, welcomeMessage: input.welcomeMessage, category: input.category,
      defaultLocation: input.defaultLocation, color: input.color, createdBy: actor,
    },
    series: input.series ?? null,
    shifts: shifts.map((shift) => ({
      startsAt: new Date(shift.startsAt).toISOString(),
      endsAt: new Date(shift.endsAt).toISOString(),
      template: shift.template,
    })),
    status: input.status,
    publishAt: input.publishAt ?? null,
    imageUrl: input.imageUrl ?? null,
    actor,
  });
  revalidatePublicOpportunities();
  return { plan };
}

export const copyEventSchema = z.object({
  eventId: z.string().min(1),
  firstDate: schoolDateSchema,
  name: z.string().min(1).max(160).optional(),
  status: opportunityStatusEnum.optional(),
});
export async function copyEvent(input: z.infer<typeof copyEventSchema>) {
  const plan = await db.copyEvent({
    eventId: input.eventId, firstDate: input.firstDate, name: input.name, status: input.status, actor,
  });
  revalidatePublicOpportunities();
  return { plan };
}

export const updateSeriesSchema = z.object({
  seriesId: z.string().min(1),
  opportunityId: z.string().min(1),
  scope: seriesEditScopeEnum,
  // .partial() of the shared template, not the defaulted variant: a patch must
  // never inject a default the caller did not ask for.
  template: shiftTemplateSchema.partial().optional(),
  schedule: opportunityScheduleSchema.optional(),
});
export async function updateSeries(input: z.infer<typeof updateSeriesSchema>) {
  if (!input.template && !input.schedule) {
    throw new ActionError(400, "provide a template patch, a schedule, or both");
  }
  // Per the DataAPI contract: a schedule change is only meaningful at "future"
  // or "series" scope — a single detached occurrence has no repeat rule left.
  if (input.schedule && input.scope === "occurrence") {
    throw new ActionError(400, "a schedule change needs scope \"future\" or \"series\"");
  }
  const plan = await db.updateSeries({
    seriesId: input.seriesId, opportunityId: input.opportunityId, scope: input.scope,
    template: input.template, schedule: input.schedule, actor,
  });
  revalidatePublicOpportunities();
  return { plan };
}

// Registry keyed by action name — the discriminated-union route and the
// OpenAPI spec generator both walk this so the two surfaces can't drift.
export const actionRegistry = {
  create_event: { schema: createEventSchema, handler: createEvent, summary: "Create a new ASB event/opportunity." },
  log_hours: { schema: logHoursSchema, handler: logHours, summary: "Grant a student volunteer hours for an event." },
  adjust_hours: { schema: adjustHoursSchema, handler: adjustHours, summary: "Correct a student's hours total with a required, audited reason." },
  assign_task: { schema: assignTaskSchema, handler: assignTask, summary: "Add a task to the ASB project board." },
  move_task: { schema: moveTaskSchema, handler: moveTask, summary: "Move a task to a new board stage." },
  send_message: { schema: sendMessageSchema, handler: sendMessage, summary: "Post a message to a team channel." },
  file_paperwork: { schema: filePaperworkSchema, handler: filePaperwork, summary: "File a new paperwork/tracking item." },
  move_paperwork: { schema: movePaperworkSchema, handler: movePaperwork, summary: "Advance a paperwork item to a new state." },
  update_opportunity: { schema: updateOpportunitySchema, handler: updateOpportunity, summary: "Edit fields on an existing event/opportunity." },
  delete_opportunity: { schema: deleteOpportunitySchema, handler: deleteOpportunity, summary: "Delete an event/opportunity." },
  cancel_signup: { schema: cancelSignupSchema, handler: cancelSignup, summary: "Cancel a student's signup for an event." },
  set_attendance: { schema: setAttendanceSchema, handler: setAttendance, summary: "Mark a signup as attended or not." },
  set_student_profile: { schema: setStudentProfileSchema, handler: setStudentProfile, summary: "Create or update a student's ASB profile." },
  resolve_triage_card: { schema: resolveTriageCardSchema, handler: resolveTriageCard, summary: "Resolve a pending triage card with a decision." },
  create_announcement: { schema: createAnnouncementSchema, handler: createAnnouncement, summary: "Post a new site-wide announcement." },
  delete_announcement: { schema: deleteAnnouncementSchema, handler: deleteAnnouncement, summary: "Delete an announcement." },
  create_event_plan: { schema: createEventPlanSchema, handler: createEventPlan, summary: "Create a parent event with an optional repeating schedule and/or explicit dated shifts, in one call." },
  copy_event: { schema: copyEventSchema, handler: copyEvent, summary: "Duplicate an existing event onto a new first date, keeping its shift structure and relative timing. Never copies signups, attendance, or hours." },
  update_series: { schema: updateSeriesSchema, handler: updateSeries, summary: "Edit a repeating event through one of its occurrences, at scope \"occurrence\", \"future\", or \"series\"." },
} as const;

export type ActionName = keyof typeof actionRegistry;
