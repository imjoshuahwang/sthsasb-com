import { db } from "@/lib/data";
import { weeklyStreak, type WeeklyStreak } from "@/lib/data/core/streak";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import type { Opportunity, ResolvedSignup } from "@/lib/types";

/** Forgiving weeks-in-a-row from a student's own signups, derived from attended
 *  shifts. Shifts worth no hours (LTAs) never count. Social only: nothing here
 *  touches hours. Shared by /me and the student home. */
export async function loadStudentStreak(
  signups: (ResolvedSignup & { opportunity: Opportunity })[],
  now: number,
): Promise<WeeklyStreak> {
  const attended = signups
    .filter((s) => s.attended === true && s.opportunity.hoursValue > 0)
    .map((s) => schoolDateOf(s.opportunity.startsAt))
    .sort();
  const today = schoolDateOf(new Date(now));
  const schoolDays = attended.length > 0 ? await db.listSchoolDays(attended[0], today) : [];
  return weeklyStreak({ attended, schoolDays, today });
}
