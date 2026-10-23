"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { validateGradeBands } from "@/lib/data/core/grade-forecast";
import { validateGradingPeriods } from "@/lib/data/core/pace-line";
import { ActionError, requireAdmin, staffAction, type ActionResult } from "@/lib/actions";
import { revalidateFor } from "../revalidate";

const emailSchema = z.string().trim().toLowerCase().email();

/** Approve (active) or reject (deleted, so it stays reversible) a pending staff account. */
async function decide(email: string, status: "active" | "deleted", fallback: string): Promise<ActionResult> {
  return staffAction(fallback, async (session) => {
    const normalized = emailSchema.parse(email);
    const account = await db.getAccount(normalized);
    if (!account || account.role !== "staff" || account.status !== "pending") {
      throw new ActionError("That account isn't waiting for approval.");
    }
    await db.setAccountStatus({ email: normalized, status, actor: session.email });
    revalidateFor("admin");
  }, { guard: () => requireAdmin("Only an ASB admin can approve staff.") });
}

export async function approveStaffAction(email: string): Promise<ActionResult> {
  return decide(email, "active", "Couldn't approve that account.");
}
export async function rejectStaffAction(email: string): Promise<ActionResult> {
  return decide(email, "deleted", "Couldn't reject that account.");
}

const rosterRowsSchema = z.object({
  rows: z.array(z.object({
    email: z.string(), studentId: z.string(), firstName: z.string(), lastName: z.string(),
    preferredName: z.string().optional(), gradeLevel: z.number(),
  })).max(5000, "That roster is too large."),
  fileName: z.string().max(200),
  hash: z.string().nullish(),
});

async function rosterBatch(input: unknown, dryRun: boolean, fallback: string) {
  return staffAction(fallback, async (session) => {
    const { rows, fileName, hash } = rosterRowsSchema.parse(input);
    const diff = await db.upsertRosterBatch({ rows, dryRun, actor: session.email, fileName, diffHash: hash });
    if (!dryRun) revalidateFor("admin");
    return diff;
  });
}

/** Dry run: writes nothing. */
export async function previewRosterAction(input: unknown) {
  return rosterBatch(input, true, "Couldn't preview that roster.");
}
/** Commit: needs the hash from the matching preview. */
export async function commitRosterAction(input: unknown) {
  return rosterBatch(input, false, "Couldn't import that roster.");
}

const hoursGoalSchema = z.number().int().min(1).max(500);

/** Any staff: the semester hours goal students see on / and /me. */
export async function setHoursGoalAction(goal: unknown): Promise<ActionResult> {
  return staffAction("Couldn't save the hours goal.", async (session) => {
    const parsed = hoursGoalSchema.safeParse(goal);
    if (!parsed.success) throw new ActionError("Enter a whole number of hours from 1 to 500.");
    await db.setSetting({ key: "hours_goal", value: parsed.data, actor: session.email });
    revalidateFor("admin");
  });
}

/** Any staff: the hours-to-grade bands behind the forecast line on /. */
export async function setGradeBandsAction(bands: unknown): Promise<ActionResult> {
  return staffAction("Couldn't save the grade bands.", async (session) => {
    try {
      validateGradeBands(bands);
    } catch (e) {
      throw new ActionError(e instanceof Error ? e.message : "Those grade bands aren't valid.");
    }
    await db.setSetting({ key: "grade_bands", value: bands, actor: session.email });
    revalidateFor("admin");
  });
}

/** Any staff: the grading-period deadlines behind the pace line on /. */
export async function setGradingPeriodsAction(periods: unknown): Promise<ActionResult> {
  return staffAction("Couldn't save the grading periods.", async (session) => {
    try {
      validateGradingPeriods(periods);
    } catch (e) {
      throw new ActionError(e instanceof Error ? e.message : "Those grading periods aren't valid.");
    }
    await db.setSetting({ key: "grading_periods", value: periods, actor: session.email });
    revalidateFor("admin");
  });
}

const atRiskLeadDaysSchema = z.number().int().min(1).max(60);

/** Any staff: how many days before a grading period closes the at-risk list appears. */
export async function setAtRiskLeadDaysAction(days: unknown): Promise<ActionResult> {
  return staffAction("Couldn't save the at-risk window.", async (session) => {
    const parsed = atRiskLeadDaysSchema.safeParse(days);
    if (!parsed.success) throw new ActionError("Enter a whole number of days from 1 to 60.");
    await db.setSetting({ key: "at_risk_lead_days", value: parsed.data, actor: session.email });
    revalidateFor("admin");
  });
}
