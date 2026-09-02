import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { isStudentEmail } from "@/lib/students";
import { GradePicker } from "@/components/admin/grade-picker";
import { PasswordResetCard } from "@/components/admin/password-reset-card";
import { StudentStatusCard } from "@/components/admin/student-status-card";
import { StudentHoursPanel } from "./student-hours-panel";
import { Skeleton } from "@/components/ui/skeleton";

export default async function AdminStudentDetailPage(props: PageProps<"/admin/students/[email]">) {
  const { email: rawEmail } = await props.params;
  const email = decodeURIComponent(rawEmail).trim().toLowerCase();
  if (!isStudentEmail(email)) notFound();

  return (
    <Suspense fallback={<StudentDetailFallback />}>
      <StudentDetailContent email={email} />
    </Suspense>
  );
}

async function StudentDetailContent({ email }: { email: string }) {
  const [session, roster, { entries, total }] = await Promise.all([
    getSession(),
    db.listStudents(),
    db.getHours(email),
  ]);

  let student = roster.find((s) => s.email === email);
  if (!student) {
    // Not in listStudents() yet (no signup or hours entry on file) — fall
    // back to the account so a brand-new registrant can still be found and
    // have their first hours or grade recorded from here.
    const account = await db.getAccount(email);
    if (!account) notFound();
    student = {
      email: account.email, name: account.name, totalHours: 0, gradeLevel: null,
      accountStatus: account.status,
    };
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/admin/students" className="text-sm text-muted-foreground hover:text-foreground">
          ← Students
        </Link>
        <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">{student.name}</h2>
        <p className="text-sm text-muted-foreground">{student.email}</p>
      </div>

      <div className="flex flex-wrap items-center gap-6">
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">Grade</span>
          <GradePicker email={student.email} name={student.name} gradeLevel={student.gradeLevel} />
        </div>
        <span className="text-sm text-muted-foreground">
          Total hours: <strong className="text-foreground">{total}</strong>
        </span>
      </div>

      <StudentHoursPanel email={student.email} name={student.name} entries={entries} />

      {/* Super-admin only: both refuse staff server-side anyway, so staff
          would only see controls that always error. */}
      {session?.isAdmin ? (
        <>
          <StudentStatusCard email={student.email} status={student.accountStatus ?? "none"} />
          <PasswordResetCard email={student.email} />
        </>
      ) : null}
    </div>
  );
}

function StudentDetailFallback() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2"><Skeleton className="h-4 w-20" /><Skeleton className="h-7 w-44" /><Skeleton className="h-4 w-56" /></div>
      <Skeleton className="h-9 w-60" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
