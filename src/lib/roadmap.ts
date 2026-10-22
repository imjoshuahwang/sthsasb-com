import type { DataAPI } from "@/lib/data/api";
import { schoolYearOfDate } from "@/lib/data/core/school-calendar";
import { schoolDateOf } from "@/lib/opportunities";
import type { SchoolDate } from "@/lib/types";

// The ST student-activities calendar, as a starting point. Dates are
// suggestions the advisor edits, never facts: `month` is the calendar month,
// `day` an approximate day in it.
export interface RoadmapEntry {
  slug: string;
  name: string;
  month: number;
  day: number;
  color: string;
}

export const ROADMAP: readonly RoadmapEntry[] = [
  { slug: "orientation", name: "Orientation", month: 8, day: 12, color: "var(--primary)" },
  { slug: "spirit-week", name: "Spirit Week", month: 9, day: 8, color: "var(--daisy)" },
  { slug: "club-rush", name: "Club Rush", month: 9, day: 4, color: "var(--forest)" },
  { slug: "homecoming", name: "Homecoming", month: 10, day: 16, color: "var(--saints)" },
  { slug: "halloween", name: "Halloween", month: 10, day: 30, color: "var(--chart-3)" },
  { slug: "college-fair", name: "College Fair", month: 11, day: 12, color: "var(--meadow-light)" },
  { slug: "ap-elective-fair", name: "AP/Elective Fair", month: 2, day: 11, color: "var(--chart-4)" },
  { slug: "saint-showdown", name: "Saint Showdown", month: 3, day: 19, color: "var(--destructive)" },
  { slug: "prom", name: "Prom", month: 4, day: 25, color: "var(--saints)" },
  { slug: "honor-night", name: "Honor Night", month: 5, day: 20, color: "var(--forest)" },
];

const pad = (n: number) => String(n).padStart(2, "0");

/** Aug-Dec fall in the school year's first calendar year, Jan-Jun in the next. */
function dateFor(entry: RoadmapEntry, startYear: number): SchoolDate {
  const year = entry.month >= 7 ? startYear : startYear + 1;
  return `${year}-${pad(entry.month)}-${pad(entry.day)}`;
}

/** Idempotency key. Events carry no slug column, so the school year is part of
 *  the name ("Homecoming 2026-27"): a second run finds it and skips. */
export const roadmapEventName = (entry: RoadmapEntry, schoolYear: string) => `${entry.name} ${schoolYear}`;

export interface RoadmapSeedResult {
  schoolYear: string;
  created: string[];
  skipped: string[];
}

/** Creates this school year's roadmap as draft events (one single-date series
 *  each). Drafts stay off the student board until staff publish them. Safe to
 *  run twice: entries whose named event already exists, in any status, are
 *  skipped. Sends nothing. */
export async function seedRoadmap(
  db: Pick<DataAPI, "listEventPlans" | "createEventPlan">,
  actor: string,
  now: Date = new Date(),
): Promise<RoadmapSeedResult> {
  const schoolYear = schoolYearOfDate(schoolDateOf(now));
  const startYear = Number(schoolYear.slice(0, 4));
  const existing = new Set((await db.listEventPlans({ includeHidden: true })).map((p) => p.event.name));
  const result: RoadmapSeedResult = { schoolYear, created: [], skipped: [] };
  for (const entry of ROADMAP) {
    const name = roadmapEventName(entry, schoolYear);
    if (existing.has(name)) { result.skipped.push(name); continue; }
    await db.createEventPlan({
      event: { name, welcomeMessage: "", category: "", defaultLocation: "TBD", color: entry.color, createdBy: actor },
      series: {
        template: {
          title: name, description: "", location: "TBD", startTime: "15:00",
          durationMinutes: 120, capacity: 10, hoursValue: 2, bonusHours: 0,
        },
        schedule: { kind: "dates", dates: [dateFor(entry, startYear)] },
      },
      status: "draft", actor,
    });
    result.created.push(name);
  }
  return result;
}
