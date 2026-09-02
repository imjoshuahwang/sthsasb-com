import { getCachedRoster } from "@/lib/data/admin-cache";
import { isStudentEmail } from "@/lib/students";
import { StudentDirectory } from "./student-directory";

/**
 * Every student (not staff/admin) from the cached roster, with name/email/
 * grade/hours. `?filter=no-hours` (linked from the dashboard's zero-hours
 * callout) narrows to students with a zero total on load; the free-text
 * search box filters client-side from there.
 */
export default async function AdminStudentsPage(props: PageProps<"/admin/students">) {
  const searchParams = await props.searchParams;
  const rawFilter = searchParams.filter;
  const filter = (Array.isArray(rawFilter) ? rawFilter[0] : rawFilter) === "no-hours" ? "no-hours" : "all";

  const roster = await getCachedRoster();
  const students = roster
    .filter((s) => isStudentEmail(s.email))
    .map((s) => ({
      email: s.email, name: s.name, totalHours: s.totalHours, gradeLevel: s.gradeLevel,
      accountStatus: s.accountStatus ?? "none",
    }));

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-medium text-foreground">Students</h2>
      <StudentDirectory students={students} initialFilter={filter} />
    </div>
  );
}
