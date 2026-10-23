import { format } from "date-fns";
import type { AtRiskStudent } from "@/lib/data/core/at-risk";

export type AtRiskRowView = {
  email: string; name: string; hours: number; target: number; projected: number; lastShift: string; href: string;
};

/** Display rows, in the data layer's worst-first order. */
export function atRiskRows(list: readonly AtRiskStudent[]): AtRiskRowView[] {
  return list.map((s) => ({
    email: s.email, name: s.name, hours: s.hours, target: s.target, projected: s.projectedHours,
    lastShift: s.lastShiftOn ? format(new Date(`${s.lastShiftOn}T12:00:00`), "MMM d") : "None",
    href: `/admin/students/${encodeURIComponent(s.email)}`,
  }));
}

export function atRiskCsvRows(list: readonly AtRiskStudent[]): Record<string, string | number>[] {
  return list.map((s) => ({
    Name: s.name, Email: s.email, Period: s.period, Hours: s.hours, Target: s.target,
    Projected: s.projectedHours, "Last shift": s.lastShiftOn ?? "",
  }));
}
