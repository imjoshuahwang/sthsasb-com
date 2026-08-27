import { Wide, PageHeader } from "@/components/shell/page-header";
import { HoursTabs } from "@/components/admin/hours-tabs";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { roundUpHours } from "@/lib/hours";

/**
 * Hours, split by who earned them.
 *
 * Students and staff are genuinely different records: a student's hours count
 * toward a semester requirement and appear on a public leaderboard, an adult's
 * are a flat tally for a chaperone log and must never show up beside a
 * student's. One table for both was quietly wrong.
 */
export default async function AdminHoursPage(props: PageProps<"/admin/hours">) {
  const searchParams = await props.searchParams;
  const initialTab = searchParams.tab === "staff" ? "staff" : "students";

  const roster = await db.listStudents();
  const students = await Promise.all(
    roster.map(async ({ email, name }) => {
      const { entries, total } = await db.getHours(email);
      return {
        email,
        name,
        total: roundUpHours(total),
        entries: entries.map((e) => ({
          id: e.id,
          hours: roundUpHours(e.hours),
          source: e.source,
          opportunityTitle: e.opportunityTitle ?? null,
          note: e.note ?? null,
          createdAt: e.createdAt,
        })),
      };
    }),
  );

  const staffHours = ops.listStaffHours();
  const staffTotals = ops.listStaff().map((s) => ({
    email: s.email,
    name: s.name,
    department: s.department,
    total: roundUpHours(staffHours.filter((h) => h.staffEmail === s.email).reduce((sum, h) => sum + h.hours, 0)),
    entries: staffHours
      .filter((h) => h.staffEmail === s.email)
      .map((h) => ({ id: h.id, hours: roundUpHours(h.hours), note: h.note, createdAt: h.createdAt })),
  }));

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Hours"
        subtitle="Every credited hour, and where it came from. Adjustments round up to the nearest whole hour."
      />
      <HoursTabs students={students} staff={staffTotals} initialTab={initialTab} />
    </Wide>
  );
}
