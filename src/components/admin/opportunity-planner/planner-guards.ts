// Small pure checks the planner and the shift rows share, kept apart from the
// components so they can be tested without a DOM.

import type { OpportunityStatus } from "@/lib/types";
import { emptyDraft, type PlannerDraft } from "./planner-model";

/** True once the draft differs from a fresh one, i.e. discarding would lose work. */
export function isDraftDirty(draft: PlannerDraft, today?: string): boolean {
  return JSON.stringify(draft) !== JSON.stringify(emptyDraft(today));
}

export type NumericErrors = Partial<
  Record<"durationMinutes" | "capacity" | "hoursValue" | "bonusHours", string>
>;

export function numericErrors(d: PlannerDraft): NumericErrors {
  const out: NumericErrors = {};
  if (d.roles.length > 0) return out;
  if (!Number.isFinite(d.durationMinutes)) out.durationMinutes = "Enter a duration in minutes.";
  else if (!Number.isInteger(d.durationMinutes)) out.durationMinutes = "Use whole minutes.";
  else if (d.durationMinutes < 1 || d.durationMinutes > 1440) out.durationMinutes = "Between 1 and 1,440 minutes.";

  if (!Number.isFinite(d.capacity)) out.capacity = "Enter a capacity.";
  else if (!Number.isInteger(d.capacity)) out.capacity = "Use a whole number of students.";
  else if (d.capacity < 1) out.capacity = "Capacity must be at least 1.";

  if (!Number.isFinite(d.hoursValue)) out.hoursValue = "Enter the hours a shift is worth.";
  else if (d.hoursValue < 0) out.hoursValue = "Hours can't be negative.";

  if (!Number.isFinite(d.bonusHours)) out.bonusHours = "Enter bonus hours (0 for none).";
  else if (d.bonusHours < 0) out.bonusHours = "Bonus hours can't be negative.";
  return out;
}

/** Closing or archiving a shift people are signed up for is the one status
 *  change worth a second click. */
export function statusChangeNeedsConfirm(
  from: OpportunityStatus,
  to: OpportunityStatus,
  signupCount: number,
): boolean {
  return from !== to && signupCount > 0 && (to === "closed" || to === "archived");
}

export function deleteShiftWarning(confirmed: number, waitlist: number): string {
  if (confirmed === 0 && waitlist === 0) return "No one has signed up for this shift. This can't be undone.";
  const parts = [`${confirmed} confirmed`];
  if (waitlist > 0) parts.push(`${waitlist} on the waitlist`);
  return `This removes the shift for ${parts.join(" and ")}. This can't be undone.`;
}

/** Why Next is disabled, or null when it isn't. */
export function nextHint(step: number, detailsOk: boolean, previewError: string | null): string | null {
  if (step === 0) return detailsOk ? null : "Add an event name and a default location to continue.";
  return previewError;
}
