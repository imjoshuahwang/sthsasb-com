import { db } from "@/lib/data";
import { HoursSheet } from "@/components/admin/hours-sheet";
import { isAdminEmail, isStudentEmail, properName } from "@/lib/students";

// Roster comes from db.listStudents(): the union of everyone who has ever
// signed up OR received hours, so manually-awarded students appear too.
// isStudent is resolved here because the domain rule lives in a server-only
// env var — the client sheet just renders what it's told, and it uses that flag
// to keep the two populations on separate tabs. Sorted by hours alone, staff
// held every one of the top rows: the highest teacher has 140.5h against a top
// student of 20h, which made this page read as a leaderboard of teachers.
//
// displayLabel is the name cased the way the public board cases it, so
// "timothy trotto" here and "Timothy T." there are visibly the same man.
//
// Password reset moved to /admin/students/[email] — scoped to one student
// instead of a free-text email field with no directory behind it.
export default async function AdminHoursPage() {
  const roster = await db.listStudents();
  const countedRoster = roster.filter(({ email }) => !isAdminEmail(email));
  const hoursByEmail = await db.getHoursForEmails(countedRoster.map(({ email }) => email));
  const students = countedRoster.map(({ email, name, gradeLevel }) => {
    const { entries, total } = hoursByEmail.get(email) ?? { entries: [], total: 0 };
    return {
      email,
      name,
      displayLabel: properName(name),
      gradeLevel,
      isStudent: isStudentEmail(email),
      entries,
      // Three seeded rows carry ten-decimal hours; the badge rendered them
      // raw. Cents, not tenths — district hours come in quarters.
      total: Math.round(total * 100) / 100,
    };
  });
  return (
    <div className="flex flex-col gap-6">
      <HoursSheet students={students} />
    </div>
  );
}
