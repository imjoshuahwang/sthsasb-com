import { db } from "@/lib/data";
import { HoursSheet } from "@/components/admin/hours-sheet";
import { isStudentEmail } from "@/lib/students";

// Roster comes from db.listStudents(): the union of everyone who has ever
// signed up OR received hours, so manually-awarded students appear too.
// isStudent is resolved here because the domain rule lives in a server-only
// env var — the client sheet just renders what it's told.
//
// Password reset moved to /admin/students/[email] — scoped to one student
// instead of a free-text email field with no directory behind it.
export default async function AdminHoursPage() {
  const roster = await db.listStudents();
  const students = await Promise.all(
    roster.map(async ({ email, name, gradeLevel }) => {
      const { entries, total } = await db.getHours(email);
      return { email, name, gradeLevel, isStudent: isStudentEmail(email), entries, total };
    }),
  );
  return (
    <div className="flex flex-col gap-6">
      <HoursSheet students={students} />
    </div>
  );
}
