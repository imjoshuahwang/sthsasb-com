"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { revalidatePublicLeaderboard, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { revalidateAdminReads } from "@/lib/data/admin-cache";
import { opportunityScheduleSchema, schoolDateSchema, timeOfDaySchema } from "@/lib/opportunities/schedule";
import type {
  Announcement, EventPlan, Opportunity, OpportunityStatus, TriageCard, TriageHistoryEntry,
} from "@/lib/types";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** Every admin surface reads the same rows, so they all refresh together. */
function revalidateAdmin() {
  for (const path of [
    "/",
    "/admin",
    "/admin/opportunities",
    "/admin/calendar",
    "/admin/triage",
    "/admin/signups",
    "/admin/hours",
    "/admin/clubs",
    "/admin/audit",
    "/admin/students",
    "/admin/gatsby",
    "/admin/settings",
  ]) {
    revalidatePath(path);
  }
  // Same sweep at the tag level — the cached admin reads in
  // src/lib/data/admin-cache.ts are not covered by revalidatePath.
  revalidateAdminReads();
}

/** ZodError.message is the raw JSON issues array, not a sentence — surfacing
 *  it directly dumps that JSON onto the page instead of a toast. */
function actionErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? fallback;
  if (e instanceof Error) return e.message;
  return fallback;
}

/** Day-to-day ASB work: staff and admins alike. Super-admin-only actions
 *  (password resets, role management) check session.isAdmin themselves. */
async function requireStaff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Not signed in as ASB staff.");
  return session;
}

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  location: z.string().min(1).optional(),
  category: z.string().optional(),
  // min(1), matching createSchema — an edit used to be able to drop a live
  // event to zero capacity, silently waitlisting everyone already signed up.
  capacity: z.number().int().min(1, "Capacity must be at least 1.").optional(),
  hoursValue: z.number().min(0).optional(),
  bonusHours: z.number().min(0, "Bonus hours can't be negative.").optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
  color: z.string().min(1).optional(),
});

export async function updateOpportunityAction(
  id: string,
  patch: Partial<Pick<Opportunity, "title" | "location" | "category" | "capacity" | "hoursValue" | "bonusHours" | "status" | "color">>,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireStaff();
    const parsed = patchSchema.parse(patch);
    const updated = await db.updateOpportunity(id, parsed, session.email);
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Failed to update opportunity.") };
  }
}

const createSchema = z.object({
  title: z.string().min(1, "Title is required."),
  description: z.string().default(""),
  location: z.string().min(1, "Location is required."),
  category: z.string().default(""),
  startsAt: z.string().min(1, "Start date/time is required."),
  endsAt: z.string().min(1, "End date/time is required."),
  capacity: z.number().int().min(1, "Capacity must be at least 1."),
  hoursValue: z.number().min(0, "Hours value can't be negative."),
  color: z.string().min(1),
  status: z.enum(["draft", "scheduled", "open"]),
  publishAt: z.string().nullable().optional(),
});

export async function createOpportunityAction(
  input: z.infer<typeof createSchema>,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireStaff();
    const parsed = createSchema.parse(input);
    const startsAtIso = new Date(parsed.startsAt).toISOString();
    const endsAtIso = new Date(parsed.endsAt).toISOString();
    if (new Date(endsAtIso) <= new Date(startsAtIso)) {
      return { ok: false, error: "End time must be after the start time." };
    }
    const created = await db.createOpportunity({
      title: parsed.title,
      description: parsed.description,
      location: parsed.location,
      category: parsed.category,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      capacity: parsed.capacity,
      hoursValue: parsed.hoursValue,
      color: parsed.color,
      status: parsed.status as OpportunityStatus,
      publishAt: parsed.status === "scheduled" && parsed.publishAt
        ? new Date(parsed.publishAt).toISOString()
        : null,
      imageUrl: null,
      createdBy: session.email,
    });
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: created };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Failed to create opportunity.") };
  }
}

export async function deleteOpportunityAction(id: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await db.deleteOpportunity(id, session.email);
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Failed to delete opportunity.") };
  }
}

// ---------------------------------------------------------------------------
// Triage deck
// ---------------------------------------------------------------------------

const triageSchema = z.object({
  cardId: z.string().min(1),
  decision: z.enum(["yes", "no", "remind_later"]),
  kind: z.enum(["attendance", "staffing", "club_review", "hours_request"]),
  // Minted client-side once per visit to a kind's deck — groups every card
  // decided in that sitting so "undo the deck I just did" knows where it
  // starts. Omitted calls (Gatsby's own actions, tests) each get their own
  // singleton session in the data layer.
  sessionId: z.string().min(1).optional(),
});

// Only these two kinds can move a student's hours total: attendance
// decisions flip a signup's attended flag (which feeds the hours calc), and
// hours_request decisions directly grant/deny hours. Staffing delegation and
// club review never touch a student's hours, so re-deriving the public
// leaderboard for those is wasted work — and briefly serves a stale
// re-render for everything else after every triage card, regardless of kind.
const HOURS_AFFECTING_KINDS: ReadonlySet<TriageCard["kind"]> = new Set(["attendance", "hours_request"]);

/** One card, one answer. Returns the next deck so the client never refetches. */
export async function resolveTriageCardAction(
  input: z.infer<typeof triageSchema>,
): Promise<ActionResult<{ message: string; cards: TriageCard[]; historyId?: string }>> {
  try {
    const session = await requireStaff();
    const { cardId, decision, kind, sessionId } = triageSchema.parse(input);
    const result = await db.resolveTriageCard({ cardId, decision, actor: session.email, sessionId });
    if (!result.ok) return { ok: false, error: result.message };
    revalidateAdmin();
    if (HOURS_AFFECTING_KINDS.has(kind)) revalidatePublicLeaderboard();
    return {
      ok: true,
      data: { message: result.message, cards: await db.listTriageCards(), historyId: result.historyId },
    };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't record that decision.") };
  }
}

/** Today's timeline — newest first, whether or not it's been undone (the
 *  panel shows the whole day so an admin can see what already got reverted). */
export async function listTriageHistoryAction(): Promise<ActionResult<TriageHistoryEntry[]>> {
  try {
    await requireStaff();
    return { ok: true, data: await db.listTriageHistory() };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't load today's decisions.") };
  }
}

/** Undoes exactly one past decision — "re-see the card I just swiped",
 *  generalized to any single entry in today's timeline. */
export async function undoTriageDecisionAction(
  historyId: string,
): Promise<ActionResult<{ message: string; cards: TriageCard[]; history: TriageHistoryEntry[] }>> {
  try {
    const session = await requireStaff();
    const result = await db.undoTriageDecision({ historyId, actor: session.email });
    if (!result.ok) return { ok: false, error: result.message };
    revalidateAdmin();
    revalidatePublicLeaderboard();
    const [cards, history] = await Promise.all([db.listTriageCards(), db.listTriageHistory()]);
    return { ok: true, data: { message: result.message, cards, history } };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't undo that decision.") };
  }
}

/** Undoes one decision and everything not-yet-undone after it in today's
 *  timeline — "undo the deck I just did" (pass that deck's first entry) and
 *  "roll back to this point" (pass any entry) are the same operation. */
export async function undoTriageFromAction(
  historyId: string,
): Promise<ActionResult<{ message: string; cards: TriageCard[]; history: TriageHistoryEntry[] }>> {
  try {
    const session = await requireStaff();
    const result = await db.undoTriageFrom({ historyId, actor: session.email });
    if (!result.ok) return { ok: false, error: result.message };
    revalidateAdmin();
    revalidatePublicLeaderboard();
    const [cards, history] = await Promise.all([db.listTriageCards(), db.listTriageHistory()]);
    return { ok: true, data: { message: result.message, cards, history } };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't undo that.") };
  }
}

// ---------------------------------------------------------------------------
// Announcements — the text that lands on the daily slide deck
// ---------------------------------------------------------------------------

export async function createAnnouncementAction(
  body: string,
  activeUntil?: string | null,
  kind: Announcement["kind"] = "info",
): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const text = z.string().trim().min(1, "Nothing to post.").max(280).parse(body);
    const parsedKind = z.enum(["info", "event", "urgent"]).parse(kind);
    await db.createAnnouncement({
      body: text, activeUntil: activeUntil || null, createdBy: session.email, kind: parsedKind,
    });
    revalidateAdmin();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't post that.") };
  }
}

export async function deleteAnnouncementAction(id: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await db.deleteAnnouncement(id, session.email);
    revalidateAdmin();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't remove that.") };
  }
}

const gradeSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  gradeLevel: z.union([z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.null()]),
});

export async function setStudentGradeAction(
  input: z.infer<typeof gradeSchema>,
): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const parsed = gradeSchema.parse(input);
    await db.setStudentGrade({ ...parsed, actor: session.email });
    revalidateAdmin();
    revalidatePath("/leaderboard");
    revalidatePublicLeaderboard();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't set that grade.") };
  }
}

// ---------------------------------------------------------------------------
// Events, series, and recurrence — what the three-step planner writes
//
// Every schedule here is parsed by opportunityScheduleSchema (the same schema
// src/lib/opportunities/schedule.ts hands the expander) BEFORE it reaches the
// backend, so an over-long or malformed repeat is refused at the boundary with
// the schema's own sentence rather than getting halfway into a publish.
// ---------------------------------------------------------------------------

const shiftTemplateActionSchema = z.object({
  title: z.string().trim().min(1, "Give the shift a title."),
  description: z.string().default(""),
  location: z.string().trim().min(1, "Location is required."),
  startTime: timeOfDaySchema,
  durationMinutes: z.number().int().min(1, "A shift has to last at least a minute.").max(24 * 60),
  capacity: z.number().int().min(1, "Capacity must be at least 1."),
  hoursValue: z.number().min(0, "Base credit can't be negative."),
  bonusHours: z.number().min(0, "Bonus hours can't be negative."),
});

const eventDetailsSchema = z.object({
  name: z.string().trim().min(1, "Event name is required."),
  welcomeMessage: z.string().default(""),
  category: z.string().default(""),
  defaultLocation: z.string().trim().min(1, "Default location is required."),
  color: z.string().min(1),
});

const createEventPlanSchema = z.object({
  event: eventDetailsSchema,
  series: z
    .object({ template: shiftTemplateActionSchema, schedule: opportunityScheduleSchema })
    .nullable()
    .optional(),
  status: z.enum(["draft", "scheduled", "open"]),
  publishAt: z.string().nullable().optional(),
});

export interface EventPlanSummary {
  eventId: string;
  name: string;
  shiftCount: number;
  /** School-local dates of every shift the save actually produced, so the
   *  caller can diff them against the preview it showed. */
  dates: string[];
}

function summarise(plan: EventPlan): EventPlanSummary {
  return {
    eventId: plan.event.id,
    name: plan.event.name,
    shiftCount: plan.shifts.length,
    dates: plan.shifts.map((s) => s.startsAt).sort(),
  };
}

/** Step 3 of the planner. One call creates the event, its repeat rule, and
 *  every generated shift — the backend is atomic, so a rejected schedule
 *  leaves nothing behind. */
export async function createEventPlanAction(
  input: z.input<typeof createEventPlanSchema>,
): Promise<ActionResult<EventPlanSummary>> {
  try {
    const session = await requireStaff();
    const parsed = createEventPlanSchema.parse(input);
    const plan = await db.createEventPlan({
      event: { ...parsed.event, createdBy: session.email },
      series: parsed.series ?? null,
      status: parsed.status as OpportunityStatus,
      publishAt:
        parsed.status === "scheduled" && parsed.publishAt
          ? new Date(parsed.publishAt).toISOString()
          : null,
      actor: session.email,
    });
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: summarise(plan) };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't create that event.") };
  }
}

const copyEventSchema = z.object({
  eventId: z.string().min(1),
  firstDate: schoolDateSchema,
  name: z.string().trim().min(1, "Give the copy a name.").optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
});

/** Duplicate an event onto a new first date. Structure and relative spacing
 *  survive; signups, attendance and hours never do. Draft by default. */
export async function copyEventAction(
  input: z.input<typeof copyEventSchema>,
): Promise<ActionResult<EventPlanSummary>> {
  try {
    const session = await requireStaff();
    const parsed = copyEventSchema.parse(input);
    const plan = await db.copyEvent({ ...parsed, actor: session.email });
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: summarise(plan) };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't copy that event.") };
  }
}

const updateSeriesSchema = z.object({
  seriesId: z.string().min(1),
  opportunityId: z.string().min(1),
  // No default, here or in the UI. "series" is the destructive answer and it
  // has to be typed out by whoever meant it.
  scope: z.enum(["occurrence", "future", "series"]),
  template: shiftTemplateActionSchema.partial().optional(),
  schedule: opportunityScheduleSchema.optional(),
});

export async function updateSeriesAction(
  input: z.input<typeof updateSeriesSchema>,
): Promise<ActionResult<EventPlanSummary>> {
  try {
    const session = await requireStaff();
    const parsed = updateSeriesSchema.parse(input);
    const plan = await db.updateSeries({ ...parsed, actor: session.email });
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: summarise(plan) };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't apply that edit.") };
  }
}

const eventPatchSchema = eventDetailsSchema.partial();

export async function updateEventAction(
  eventId: string,
  patch: z.input<typeof eventPatchSchema>,
): Promise<ActionResult<{ eventId: string; name: string }>> {
  try {
    const session = await requireStaff();
    const parsed = eventPatchSchema.parse(patch);
    const updated = await db.updateEvent(eventId, parsed, session.email);
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: { eventId: updated.id, name: updated.name } };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't update that event.") };
  }
}

export async function deleteEventAction(eventId: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await db.deleteEvent(eventId, session.email);
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't delete that event.") };
  }
}
