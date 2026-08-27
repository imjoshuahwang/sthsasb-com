import { db } from "@/lib/data";
import { currentSemester, semesterById, semestersFromDates } from "@/lib/semester";
import { HoursSheet } from "@/components/admin/hours-sheet";

// Roster comes from db.listStudents(window): the union of everyone who has
// ever signed up OR received hours, so manually-awarded students appear too.
// It already returns totalHours for the selected semester, so this page is a
// single query no matter how many students there are. Individual entries are
// fetched lazily, per student, only when that student's row is expanded —
// see getStudentEntriesAction in ./actions.ts. Hours DO NOT carry over
// between semesters, so everything here is scoped to whichever semester is
// picked (?sem=, default the current one).
export default async function AdminHoursPage({ searchParams }: PageProps<"/admin/hours">) {
  const params = await searchParams;
  const raw = params?.sem;
  const requestedId = Array.isArray(raw) ? raw[0] : raw;
  const selected = (requestedId && semesterById(requestedId)) || currentSemester();
  const hoursWindow = { startsAt: selected.startsAt, endsAt: selected.endsAt };

  const [semesterDates, roster] = await Promise.all([
    db.listHoursDates(),
    db.listStudents(hoursWindow),
  ]);
  const semesters = semestersFromDates(semesterDates);
  const students = roster.map(({ email, name, totalHours }) => ({ email, name, total: totalHours }));

  return <HoursSheet students={students} semesters={semesters} selected={selected} />;
}
