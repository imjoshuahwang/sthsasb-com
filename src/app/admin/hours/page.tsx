import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { HoursSheet } from "@/components/admin/hours-sheet";
import { PasswordResetCard } from "@/components/admin/password-reset-card";
import { isStudentEmail } from "@/lib/students";

// Roster comes from db.listStudents(): the union of everyone who has ever
// signed up OR received hours, so manually-awarded students appear too.
// isStudent is resolved here because the domain rule lives in a server-only
// env var — the client sheet just renders what it's told.
export default async function AdminHoursPage() {
  const session = await getSession();
  const roster = await db.listStudents();
  const students = await Promise.all(
    roster.map(async ({ email, name, gradeLevel }) => {
      const { entries, total } = await db.getHours(email);
      return { email, name, gradeLevel, isStudent: isStudentEmail(email), entries, total };
    }),
  );
  return (
    <div className="flex flex-col gap-6">
      {/* Super-admin only: resetPasswordAction refuses staff anyway, so
          staff would only see a control that always errors. Wave 1 moves
          this onto the per-student page. */}
      {session?.isAdmin ? <PasswordResetCard /> : null}
      <HoursSheet students={students} />
    </div>
  );
}
