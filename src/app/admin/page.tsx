import { db } from "@/lib/data";
import { currentSemester, semesterById, semestersFromDates } from "@/lib/semester";
import { SemesterPicker } from "@/components/admin/semester-picker";
import { StatCard } from "@/components/admin/stat-card";
import { ResetsPanel } from "@/components/admin/resets-panel";
import type { OpportunityWithCounts } from "@/lib/types";

/**
 * Dashboard home — the first thing Pham sees. Big numbers for "how's this
 * semester going", plus the headline feature (password reset approvals)
 * right below so he never has to hunt for it. Everything hours-shaped is
 * scoped to the semester picked in the dropdown — hours don't carry over
 * between semesters, so a number here is only ever true for one semester.
 */
export default async function AdminDashboardPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const raw = params?.sem;
  const requestedId = Array.isArray(raw) ? raw[0] : raw;
  const selected = (requestedId && semesterById(requestedId)) || currentSemester();
  const hoursWindow = { startsAt: selected.startsAt, endsAt: selected.endsAt };

  const [semesterDates, students, opportunities, pendingResets, approvedResets] = await Promise.all([
    db.listHoursDates(),
    db.listStudents(hoursWindow),
    db.listOpportunities({ includeHidden: true }),
    db.listResetRequests("pending"),
    db.listResetRequests("approved"),
  ]);

  const semesters = semestersFromDates(semesterDates);
  const totalHours = round2(students.reduce((sum, s) => sum + s.totalHours, 0));
  const studentsWithHours = students.filter((s) => s.totalHours > 0).length;

  const upcomingEvents = countUpcoming(opportunities);

  const recentlyApproved = [...approvedResets]
    .sort((a, b) => (b.decidedAt ?? "").localeCompare(a.decidedAt ?? ""))
    .slice(0, 15);

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">Dashboard</h1>
          <p className="mt-1 text-lg text-muted-foreground">{selected.label}</p>
        </div>
        <SemesterPicker semesters={semesters} selected={selected} />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Hours logged"
          value={totalHours}
          sub={selected.label}
        />
        <StatCard
          label="Students with hours"
          value={studentsWithHours}
          sub={`out of ${students.length} students — ${selected.label}`}
        />
        <StatCard label="Upcoming events" value={upcomingEvents} sub="open and not yet ended" />
        <StatCard
          label="Pending password resets"
          value={pendingResets.length}
          highlight={pendingResets.length > 0}
          sub={pendingResets.length > 0 ? "Needs a yes or no from you" : "All caught up"}
        />
      </div>

      <ResetsPanel pending={pendingResets} recentlyApproved={recentlyApproved} />
    </div>
  );
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Open and not yet ended — kept as a plain helper (not inlined in the
 * component body) so the Date.now() read doesn't trip the "components must
 * be pure" rule, same pattern as pickDefaultOpportunityId in signups/page.tsx. */
function countUpcoming(opportunities: OpportunityWithCounts[]): number {
  const now = Date.now();
  return opportunities.filter((o) => o.status === "open" && new Date(o.endsAt).getTime() >= now).length;
}
