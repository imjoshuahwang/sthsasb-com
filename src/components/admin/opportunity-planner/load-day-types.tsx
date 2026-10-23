// Server side of the event form's schedule warning: the school_days rows that
// break the weekday pattern (minimum days, no school), as { date: dayType }.
// Advisory data, so a failed read yields {} and the form just skips the warning.

import { db } from "@/lib/data";
import type { DayType } from "@/lib/data/core/school-calendar";
import { patternDayType } from "@/lib/bell-schedule";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import { NewEventButton } from "./planner-launcher";

const WINDOW_DAYS = 400;

export async function loadDayTypes(): Promise<Record<string, DayType>> {
  try {
    const now = Date.now();
    const from = schoolDateOf(new Date(now));
    const to = schoolDateOf(new Date(now + WINDOW_DAYS * 86_400_000));
    const days = await db.listSchoolDays(from, to);
    return Object.fromEntries(days.filter((d) => d.dayType !== patternDayType(d.day)).map((d) => [d.day, d.dayType]));
  } catch {
    return {};
  }
}

export async function NewEventButtonWithCalendar() {
  return <NewEventButton dayTypes={await loadDayTypes()} />;
}
