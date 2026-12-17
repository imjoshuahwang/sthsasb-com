import { afterEach, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { setClientForTests } from "../supabase/client";
import { adminDb } from "../supabase/admin";

type Entry = { student_email: string; created_at: string; hours: string; voided_at: string | null };
type Filter = { kind: string; column: string; value: unknown };

const now = new Date("2027-01-10T00:00:00Z");
const entries: Entry[] = [
  { student_email: "active@students.sths.org", created_at: "2026-12-18T20:00:00Z", hours: "10", voided_at: null },
  { student_email: "active@students.sths.org", created_at: "2027-01-01T07:30:00Z", hours: "2", voided_at: null },
  { student_email: "active@students.sths.org", created_at: "2027-01-01T08:30:00Z", hours: "3.25", voided_at: null },
  { student_email: "active@students.sths.org", created_at: "2027-01-04T20:00:00Z", hours: "99", voided_at: "2027-01-05T00:00:00Z" },
  { student_email: "active@students.sths.org", created_at: "2027-01-11T20:00:00Z", hours: "50", voided_at: null },
  { student_email: "inactive@students.sths.org", created_at: "2027-01-05T20:00:00Z", hours: "1", voided_at: null },
];

describe("Supabase grading export", () => {
  afterEach(() => setClientForTests(null));

  it("uses the earned-entry definition from v_student_totals within school-date bounds and audits the export", async () => {
    const audit: unknown[] = [];
    const queries: { table: string; filters: Filter[] }[] = [];
    const fake = {
      from(table: string) {
        const filters: Filter[] = [];
        const query = {
          select: () => query,
          order: () => query,
          is: (column: string, value: unknown) => { filters.push({ kind: "is", column, value }); return query; },
          gte: (column: string, value: unknown) => { filters.push({ kind: "gte", column, value }); return query; },
          lt: (column: string, value: unknown) => { filters.push({ kind: "lt", column, value }); return query; },
          lte: (column: string, value: unknown) => { filters.push({ kind: "lte", column, value }); return query; },
          range: async () => {
            queries.push({ table, filters });
            const rows = table === "roster" ? [
              { email: "active@students.sths.org", first_name: "Ada", last_name: "Active", grade_level: 9, active: true },
              { email: "inactive@students.sths.org", first_name: "Ivy", last_name: "Inactive", grade_level: 10, active: false },
            ] : table === "students" ? [
              { email: "active@students.sths.org", grade_level: 11 },
            ] : table === "hours_entries" ? entries.filter((entry) => filters.every(({ kind, column, value }) => {
              const field = entry[column as keyof Entry];
              if (kind === "is") return field === value;
              if (kind === "gte") return field !== null && field >= String(value);
              if (kind === "lt") return field !== null && field < String(value);
              return field !== null && field <= String(value);
            })) : [];
            return { data: rows, error: null };
          },
          insert: async (row: unknown) => { audit.push(row); return { error: null }; },
          then: (resolve: (value: unknown) => unknown) => resolve({ data: table === "app_settings" ? [
            { key: "grading_periods", value: [{ name: "S1", closes_on: "2026-12-31", target_hours: 5 }, { name: "S2", closes_on: "2027-06-03", target_hours: 5 }] },
            { key: "grade_bands", value: [{ min_hours: 0, letter: "F" }, { min_hours: 3, letter: "A" }] },
          ] : [], error: null }),
        };
        return query;
      },
    };
    setClientForTests(fake as unknown as SupabaseClient);

    const rows = await adminDb.exportPeriodGrades({ periodName: "S2", includeInactive: false, actor: "advisor@esuhsd.org", now });
    expect(rows).toEqual([{ "student name": "Ada Active", email: "active@students.sths.org", grade_level: 11, period: "S2", hours: 3.25, "grade letter": "A", "target met": "N" }]);
    // The leaderboard/home view sums exactly these earned rows (migration 0033).
    const viewTotal = entries.filter((e) => e.student_email === rows[0].email && e.voided_at === null && e.created_at <= now.toISOString())
      .reduce((sum, e) => sum + Number(e.hours), 0);
    expect(viewTotal).toBe(15.25);
    const allPeriods = await adminDb.exportPeriodGrades({ periodName: "S1", includeInactive: false, actor: "advisor@esuhsd.org", now });
    expect(allPeriods[0].hours + rows[0].hours).toBe(viewTotal);
    expect(queries.find((q) => q.table === "hours_entries")?.filters).toEqual(expect.arrayContaining([
      { kind: "is", column: "voided_at", value: null },
      { kind: "gte", column: "created_at", value: "2026-12-31T00:00:00Z" },
      { kind: "lt", column: "created_at", value: "2027-06-05T00:00:00Z" },
      { kind: "lte", column: "created_at", value: now.toISOString() },
    ]));
    expect(audit[0]).toEqual({ actor: "advisor@esuhsd.org", action: "grades.export", entity: "grading_period", entity_id: "S2", detail: "1 rows; inactive excluded" });
    const included = await adminDb.exportPeriodGrades({ periodName: "S2", includeInactive: true, actor: "advisor@esuhsd.org", now });
    expect(included.find((row) => row.email === "inactive@students.sths.org")?.hours).toBe(1);
    expect(audit[2]).toEqual({ actor: "advisor@esuhsd.org", action: "grades.export", entity: "grading_period", entity_id: "S2", detail: "2 rows; inactive included" });
  });
});
