"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { opportunityScheduleSchema, schoolDateSchema, timeOfDaySchema } from "@/lib/opportunities/schedule";
import type { EventPlan, OpportunityStatus } from "@/lib/types";
import { seedRoadmap, type RoadmapSeedResult } from "@/lib/roadmap";
import { shiftDaySchema } from "@/lib/data/core/shift-day";
import { revalidateFor } from "../revalidate";

// Events, series, and recurrence — what the three-step planner writes
//
// Every schedule here is parsed by opportunityScheduleSchema (the same schema
// src/lib/opportunities/schedule.ts hands the expander) BEFORE it reaches the
// backend, so an over-long or malformed repeat is refused at the boundary with
// the schema's own sentence rather than getting halfway into a publish.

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
  requiresSlip: z.boolean().default(false),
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
  return staffAction("Couldn't create that event.", async (session) => {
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
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return summarise(plan);
  });
}

const createShiftDaySchema = z.object({
  event: eventDetailsSchema,
  template: shiftTemplateActionSchema,
  day: shiftDaySchema,
  status: z.enum(["draft", "open"]),
  eligibleGrades: z.array(z.number().int().min(9).max(12)).nonempty().optional(),
});

export async function createShiftDayAction(
  input: z.input<typeof createShiftDaySchema>,
): Promise<ActionResult<EventPlanSummary>> {
  return staffAction("Couldn't create those shifts.", async (session) => {
    const parsed = createShiftDaySchema.parse(input);
    const plan = await db.createShiftDay({
      ...parsed,
      event: { ...parsed.event, createdBy: session.email },
      actor: session.email,
    });
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return summarise(plan);
  });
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
  return staffAction("Couldn't copy that event.", async (session) => {
    const parsed = copyEventSchema.parse(input);
    const plan = await db.copyEvent({ ...parsed, actor: session.email });
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return summarise(plan);
  });
}

const updateSeriesSchema = z.object({
  seriesId: z.string().min(1),
  opportunityId: z.string().min(1),
  // No default, here or in the UI. "series" is the destructive answer and it
  // has to be typed out by whoever meant it.
  scope: z.enum(["occurrence", "future", "series"]),
  // extend() drops description's .default("") so an absent key stays absent.
  template: shiftTemplateActionSchema.partial().extend({ description: z.string().optional() }).optional(),
  schedule: opportunityScheduleSchema.optional(),
});

export async function updateSeriesAction(
  input: z.input<typeof updateSeriesSchema>,
): Promise<ActionResult<EventPlanSummary>> {
  return staffAction("Couldn't apply that edit.", async (session) => {
    const parsed = updateSeriesSchema.parse(input);
    const plan = await db.updateSeries({ ...parsed, actor: session.email });
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return summarise(plan);
  });
}

// A patch touches only the keys it carries. .partial() alone keeps the create
// schema's .default("") / .default(false), which wrote blanks over
// welcomeMessage and category on any one-field edit.
const eventPatchSchema = z.object({
  name: eventDetailsSchema.shape.name.optional(),
  welcomeMessage: z.string().optional(),
  category: z.string().optional(),
  defaultLocation: eventDetailsSchema.shape.defaultLocation.optional(),
  color: eventDetailsSchema.shape.color.optional(),
  requiresSlip: z.boolean().optional(),
});

export async function updateEventAction(
  eventId: string,
  patch: z.input<typeof eventPatchSchema>,
): Promise<ActionResult<{ eventId: string; name: string }>> {
  return staffAction("Couldn't update that event.", async (session) => {
    const parsed = eventPatchSchema.parse(patch);
    const updated = await db.updateEvent(eventId, parsed, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return { eventId: updated.id, name: updated.name };
  });
}

export async function archiveEventAction(eventId: string): Promise<ActionResult> {
  return staffAction("Couldn't archive that event.", async (session) => {
    await db.archiveEvent(eventId, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
  });
}

export async function deleteEventAction(eventId: string): Promise<ActionResult> {
  return staffAction("Couldn't delete that event.", async (session) => {
    await db.deleteEvent(eventId, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
  });
}

/** Colour lives on the event AND on every shift, so one action writes both. */
export async function setEventColorAction(
  eventId: string,
  color: string,
): Promise<ActionResult<{ eventId: string }>> {
  return staffAction("Couldn't change that colour.", async (session) => {
    const parsed = z.string().min(1, "Pick a colour.").parse(color);
    const plan = await db.getEventPlan(eventId);
    await db.updateEvent(eventId, { color: parsed }, session.email);
    for (const shift of plan?.shifts ?? []) {
      await db.updateOpportunity(shift.id, { color: parsed }, session.email);
    }
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return { eventId };
  });
}

/** Staff button "Create this year's draft events". Drafts only, once: a second
 *  click skips what exists. See src/lib/roadmap.ts. */
export async function seedRoadmapAction(): Promise<ActionResult<RoadmapSeedResult>> {
  return staffAction("Couldn't create the draft events.", async (session) => {
    const result = await seedRoadmap(db, session.email);
    revalidateFor("admin");
    revalidatePublicOpportunities();
    return result;
  });
}
