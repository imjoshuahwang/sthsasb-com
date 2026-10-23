// Browser-local recovery for the new-event planner draft: a versioned payload
// in localStorage, validated on the way back in. Kept out of planner-model.ts
// so the model stays pure schedule maths with no storage concerns.

import { z } from "zod";
import { detailsComplete, previewSchedule, type PlannerDraft } from "./planner-model";

/** Browser-local only: this draft never leaves the device or becomes an event. */
export const PLANNER_DRAFT_STORAGE_KEY = "asb:admin:new-event-planner-draft";
export const PLANNER_DRAFT_STORAGE_VERSION = 1;

export interface PlannerDraftRecovery {
  draft: PlannerDraft;
  step: number;
}

const schoolDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}, "Expected a real calendar date");

const timeSchema = z.string().regex(/^\d{2}:\d{2}$/).refine((value) => {
  const [hours, minutes] = value.split(":").map(Number);
  return hours < 24 && minutes < 60;
}, "Expected a valid time");

const plannerDraftSchema = z.object({
  name: z.string().max(500),
  welcomeMessage: z.string().max(5_000),
  category: z.string().max(200),
  defaultLocation: z.string().max(500),
  color: z.string().max(100),
  requiresSlip: z.boolean().default(false),
  eventKind: z.enum(["", "prom", "homecoming", "saint_showdown", "club_rush", "college_fair"]).default(""),
  roles: z.array(z.object({
    title: z.string(), description: z.string(), details: z.string().max(500).optional(), location: z.string(), startTime: timeSchema,
    durationMinutes: z.number().finite().int().min(1).max(1_440),
    capacity: z.number().finite().int().min(1).max(10_000),
    hoursValue: z.number().finite().min(0).max(10_000),
    bonusHours: z.number().finite().min(0).max(10_000),
  })).max(30).default([]),
  kind: z.enum(["dates", "daily", "weekly", "monthly"]),
  dates: z.array(schoolDateSchema).max(366),
  startsOn: schoolDateSchema,
  endsOn: schoolDateSchema,
  interval: z.number().finite().int().min(1).max(366),
  weekdays: z.array(z.number().finite().int().min(0).max(6)).max(7),
  monthlyMode: z.enum(["day_of_month", "weekday_of_month"]),
  dayOfMonth: z.number().finite().int().min(1).max(31),
  ordinal: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(-1)]),
  weekday: z.number().finite().int().min(0).max(6),
  description: z.string().max(5_000),
  details: z.string().max(500).default(""),
  startTime: timeSchema,
  durationMinutes: z.number().finite().int().min(1).max(1_440),
  capacity: z.number().finite().int().min(1).max(10_000),
  hoursValue: z.number().finite().min(0).max(10_000),
  bonusHours: z.number().finite().min(0).max(10_000),
});

const plannerDraftRecoverySchema = z.object({
  version: z.literal(PLANNER_DRAFT_STORAGE_VERSION),
  draft: plannerDraftSchema,
  step: z.number().finite().int().min(0).max(2),
});

function restoredStep(draft: PlannerDraft, step: number): number {
  if (!detailsComplete(draft)) return 0;
  if (step === 2 && previewSchedule(draft).error !== null) return 1;
  return step;
}

/** Converts a recovery record to a versioned JSON payload without browser APIs. */
export function serializePlannerDraftRecovery(recovery: PlannerDraftRecovery): string {
  return JSON.stringify({
    version: PLANNER_DRAFT_STORAGE_VERSION,
    draft: recovery.draft,
    step: recovery.step,
  });
}

/** Invalid, stale, or unsafe browser data is ignored rather than partially merged. */
export function restorePlannerDraftRecovery(raw: string | null): PlannerDraftRecovery | null {
  if (!raw) return null;
  try {
    const parsed = plannerDraftRecoverySchema.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const draft = parsed.data.draft as PlannerDraft;
    return { draft, step: restoredStep(draft, parsed.data.step) };
  } catch {
    return null;
  }
}

type PlannerDraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Storage failures (including private browsing) intentionally leave the planner usable. */
export function readPlannerDraftRecovery(storage: PlannerDraftStorage): PlannerDraftRecovery | null {
  try {
    return restorePlannerDraftRecovery(storage.getItem(PLANNER_DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function writePlannerDraftRecovery(storage: PlannerDraftStorage, recovery: PlannerDraftRecovery): boolean {
  try {
    storage.setItem(PLANNER_DRAFT_STORAGE_KEY, serializePlannerDraftRecovery(recovery));
    return true;
  } catch {
    return false;
  }
}

export function clearPlannerDraftRecovery(storage: PlannerDraftStorage): boolean {
  try {
    storage.removeItem(PLANNER_DRAFT_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** Coordinates a clear with the passive React persistence effect. A successful
 * save can resolve before an already-scheduled effect runs; that stale effect
 * must consume this guard instead of recreating the recovered draft. */
export function createPlannerDraftRecoveryPersistence() {
  let skipNextPersist = false;
  return {
    persist(storage: PlannerDraftStorage, recovery: PlannerDraftRecovery): boolean {
      if (skipNextPersist) {
        skipNextPersist = false;
        return false;
      }
      return writePlannerDraftRecovery(storage, recovery);
    },
    clear(storage: PlannerDraftStorage): boolean {
      skipNextPersist = true;
      return clearPlannerDraftRecovery(storage);
    },
  };
}
