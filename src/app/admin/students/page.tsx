import { Suspense } from "react";
import { getCachedRoster } from "@/lib/data/admin-cache";
import { isStudentEmail } from "@/lib/students";
import { Skeleton } from "@/components/ui/skeleton";
import { StudentDirectory } from "./student-directory";

type StudentSearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Every student (not staff/admin) from the cached roster, with name/email/
 * grade/hours. `?filter=no-hours` (linked from the dashboard's zero-hours
 * callout) narrows to students with a zero total on load; the free-text
 * search box filters client-side from there.
 */
export default function AdminStudentsPage({ searchParams }: { searchParams: StudentSearchParams }) {
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-base font-medium text-foreground">Students</h2>
      <Suspense fallback={<StudentDirectoryFallback />}>
        <StudentDirectoryContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StudentDirectoryContent({ searchParams: searchParamsPromise }: { searchParams: StudentSearchParams }) {
  const [searchParams, roster] = await Promise.all([searchParamsPromise, getCachedRoster()]);
  const rawFilter = searchParams.filter;
  const filter = (Array.isArray(rawFilter) ? rawFilter[0] : rawFilter) === "no-hours" ? "no-hours" : "all";

  const students = roster
    .filter((s) => isStudentEmail(s.email))
    .map((s) => ({
      email: s.email, name: s.name, totalHours: s.totalHours, gradeLevel: s.gradeLevel,
      accountStatus: s.accountStatus ?? "none",
    }));

  return <StudentDirectory students={students} initialFilter={filter} />;
}

function StudentDirectoryFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="flex flex-col gap-px overflow-hidden rounded-xl border border-border">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full rounded-none" />
        ))}
      </div>
    </div>
  );
}
