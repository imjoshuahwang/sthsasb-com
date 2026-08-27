import { Wide, PageHeader } from "@/components/shell/page-header";
import { HoursTabs } from "@/components/admin/hours-tabs";
import { StatTile } from "@/components/shell/stat-tile";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { roundUpHours } from "@/lib/hours";
import { categorizeHours, HOURS_CATEGORY_LABEL, type HoursCategory } from "@/lib/hours-category";
import { YearBundleExport } from "@/components/admin/year-bundle-export";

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

  // Where hours came from, in the four buckets a graduation or NHS requirement
  // might actually distinguish — inferred from title/note text, since nothing
  // asks a student or an admin to pick a category by hand.
  const categoryTotals = new Map<HoursCategory | "other", number>();
  for (const s of students) {
    for (const e of s.entries) {
      const cat = categorizeHours(e.opportunityTitle, e.note);
      categoryTotals.set(cat, (categoryTotals.get(cat) ?? 0) + e.hours);
    }
  }
  const byCategory = (["athletics", "dances", "clubs", "office", "other"] as const)
    .map((id) => ({ id, label: HOURS_CATEGORY_LABEL[id], hours: roundUpHours(categoryTotals.get(id) ?? 0) }))
    .filter((c) => c.hours > 0);

  const staffHours = ops.listStaffHours();
  const paperwork = ops.listPaperwork();
  const meetings = ops.listMeetings();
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
        actions={
          <YearBundleExport
            students={students.map((student) => ({ name: student.name, email: student.email, totalHours: student.total, entries: student.entries.length }))}
            paperwork={paperwork.map((item) => ({ id: item.id, kind: item.kind, club: item.club, summary: item.summary, status: item.status, amount: item.amount ?? "", meeting: item.meetingNumber ?? "" }))}
            meetings={meetings.map((meeting) => ({ number: meeting.number, date: meeting.date, location: meeting.location, present: meeting.present.length, absent: meeting.absent.length }))}
          />
        }
      />
      {byCategory.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h2 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">
            Student hours by category
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {byCategory.map((c) => (
              <StatTile key={c.id} label={c.label} value={`${c.hours}h`} />
            ))}
          </div>
        </section>
      )}
      <HoursTabs students={students} staff={staffTotals} initialTab={initialTab} />
    </Wide>
  );
}
