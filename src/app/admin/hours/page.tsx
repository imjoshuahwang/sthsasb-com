import { db } from "@/lib/data";
import { HoursSheet } from "@/components/admin/hours-sheet";

// Roster comes from db.listStudents(): the union of everyone who has ever
// signed up OR received hours, so manually-awarded students appear too.
export default async function AdminHoursPage() {
  const roster = await db.listStudents();
  const students = await Promise.all(
    roster.map(async ({ email, name }) => {
      const { entries, total } = await db.getHours(email);
      return { email, name, entries, total };
    }),
  );
  return <HoursSheet students={students} />;
}
