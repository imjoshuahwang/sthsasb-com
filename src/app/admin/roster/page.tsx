import { db } from "@/lib/data";
import { currentSemester, semesterById, semestersFromDates } from "@/lib/semester";
import { RosterView } from "@/components/admin/roster-view";

// The real ASB roster — every student account, so Pham can confirm who has
// one — cross-referenced against this semester's hours so the students with
// zero hours (his follow-up list) are one click away.
export default async function AdminRosterPage({ searchParams }: PageProps<"/admin/roster">) {
  const params = await searchParams;
  const raw = params?.sem;
  const requestedId = Array.isArray(raw) ? raw[0] : raw;
  const selected = (requestedId && semesterById(requestedId)) || currentSemester();
  const hoursWindow = { startsAt: selected.startsAt, endsAt: selected.endsAt };

  const [semesterDates, accounts, studentTotals] = await Promise.all([
    db.listHoursDates(),
    db.listAccounts("student"),
    db.listStudents(hoursWindow),
  ]);
  const semesters = semestersFromDates(semesterDates);
  const totalsByEmail = new Map(studentTotals.map((s) => [s.email, s.totalHours]));

  const students = accounts.map((a) => ({
    email: a.email,
    name: a.name,
    hoursThisSemester: totalsByEmail.get(a.email) ?? 0,
    lastLoginAt: a.lastLoginAt ?? null,
  }));

  return <RosterView students={students} semesters={semesters} selected={selected} />;
}
