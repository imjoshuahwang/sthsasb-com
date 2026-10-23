import { REFLECTION_WINDOW_MS } from "@/lib/data/core/signups";
import type { Opportunity, ResolvedSignup } from "@/lib/types";
import { ReflectionForm } from "./reflection-form";

type Row = ResolvedSignup & { opportunity: Opportunity };

/** The most recent attended shift that has ended, is still inside the reflection
 *  window and has no reflection yet. Null when the latest attended shift is done. */
export function pickReflectionShift(signups: Row[], now: number): Row | null {
  const ended = signups
    .filter((s) => s.attended === true && Date.parse(s.opportunity.endsAt) <= now && now <= Date.parse(s.opportunity.endsAt) + REFLECTION_WINDOW_MS)
    .sort((a, b) => b.opportunity.endsAt.localeCompare(a.opportunity.endsAt));
  const latest = ended[0];
  return latest && !latest.reflection ? latest : null;
}

export function ReflectionPrompt({ signups, now }: { signups: Row[]; now: number }) {
  const shift = pickReflectionShift(signups, now);
  return shift ? <ReflectionForm signupId={shift.id} title={shift.opportunity.title} /> : null;
}
