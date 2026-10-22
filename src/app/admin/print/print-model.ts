import type { GradeLevel } from "@/lib/types";

export const DEFAULT_HOURS_GOAL = 25; // until #144 lands a staff-set goal

export type ReportRow = { email: string; name: string; gradeLevel: GradeLevel | null; total: number };
export type GradePage = { grade: GradeLevel | null; rows: ReportRow[] };

/** One page per grade (9-12, then ungraded); names sorted within a page. */
export function gradePages(rows: ReportRow[]): GradePage[] {
  const by = new Map<GradeLevel | null, ReportRow[]>();
  for (const r of rows) by.set(r.gradeLevel, [...(by.get(r.gradeLevel) ?? []), r]);
  const order = (g: GradeLevel | null) => g ?? 99;
  return [...by.entries()]
    .sort(([a], [b]) => order(a) - order(b))
    .map(([grade, list]) => ({ grade, rows: [...list].sort((a, b) => a.name.localeCompare(b.name)) }));
}
