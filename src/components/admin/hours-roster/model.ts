import type { RosterSearchMatch } from "@/lib/student-search";
import type { StudentHoursRow } from "@/components/admin/student-hours-types";

/** Pure selection rules for the hours roster, kept out of React so they are testable. */

export interface SelectionSummary { total: number; hidden: number }

/** Selections persist across searches, so some may sit outside the rows now on screen. */
export function selectionSummary(selected: ReadonlySet<string>, shownEmails: readonly string[]): SelectionSummary {
  const shown = new Set(shownEmails);
  let hidden = 0;
  for (const email of selected) if (!shown.has(email)) hidden++;
  return { total: selected.size, hidden };
}

export function selectionLabel({ total, hidden }: SelectionSummary): string {
  return hidden > 0 ? `${total} selected (${hidden} not shown)` : `${total} selected`;
}

export interface BulkFailure { email: string; name: string; error?: string }

/** Failures only count while the student is still selected. */
export function pruneFailed(failed: readonly BulkFailure[], selected: ReadonlySet<string>): BulkFailure[] {
  return failed.filter((student) => selected.has(student.email));
}

/** After a bulk adjust only the students who failed stay selected, ready to retry. */
export function selectionAfterBulk(failed: readonly BulkFailure[]): Set<string> {
  return new Set(failed.map((student) => student.email));
}

/** Local slip toggles layered over server rows so a click shows at once. */
export function withSlipOverrides(rows: StudentHoursRow[], overrides: Readonly<Record<string, boolean>>): StudentHoursRow[] {
  if (Object.keys(overrides).length === 0) return rows;
  return rows.map((row) => (row.email in overrides ? { ...row, slipOnFile: overrides[row.email] } : row));
}

export type Population = "students" | "staff";
export type SortKey = "name" | "email" | "grade" | "total";
export type SortDirection = "ascending" | "descending";
export type RosterRow = RosterSearchMatch<StudentHoursRow>;

function compareValue(row: StudentHoursRow, key: SortKey): string | number {
  if (key === "name") return row.displayLabel;
  if (key === "email") return row.email;
  if (key === "grade") return row.gradeLevel ?? -1;
  return row.total;
}

export function sortRows(rows: RosterRow[], key: SortKey, direction: SortDirection, hasQuery: boolean): RosterRow[] {
  return [...rows].sort((left, right) => {
    if (hasQuery && left.rank !== right.rank) return left.rank - right.rank;
    if (hasQuery && left.distance !== right.distance) return left.distance - right.distance;
    const a = compareValue(left.item, key);
    const b = compareValue(right.item, key);
    const compared = typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
    if (compared !== 0) return direction === "ascending" ? compared : -compared;
    return left.item.displayLabel.localeCompare(right.item.displayLabel) || left.item.email.localeCompare(right.item.email);
  });
}
