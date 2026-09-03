import { Suspense } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { isStudentEmail } from "@/lib/students";
import { PasswordResetCard } from "@/components/admin/password-reset-card";
import { StudentStatusCard } from "@/components/admin/student-status-card";
import { StudentSettingsDialog } from "@/components/admin/student-settings-dialog";
import { StudentProfileCard } from "@/components/admin/student-profile-card";
import { StudentNoteCard } from "@/components/admin/student-note-card";
import { StudentHoursPanel } from "./student-hours-panel";
import { StudentSignupsPanel } from "./student-signups-panel";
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
  const [session, roster, { entries, total }, profile, signups] = await Promise.all([
    getSession(),
    db.listStudents(),
    db.getHours(email),
    db.getStudentProfile(email),
    db.listSignupsForStudent(email),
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
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link href="/admin/students" className="text-sm text-muted-foreground hover:text-foreground">
            ← Students
          </Link>
          <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">{student.name}</h2>
          <p className="text-sm text-muted-foreground">{student.email}</p>
        </div>
        <StudentSettingsDialog
          email={student.email}
          name={student.name}
          hasAccount={(student.accountStatus ?? "none") !== "none"}
        />
      </div>

      <span className="text-sm text-muted-foreground">Total hours: <strong className="text-foreground">{total}</strong></span>

      <StudentProfileCard email={student.email} name={student.name} profile={profile} />
      <StudentSignupsPanel signups={signups} />
      <StudentNoteCard email={student.email} />

      <StudentHoursPanel email={student.email} name={student.name} entries={entries} />

      <StudentStatusCard email={student.email} status={student.accountStatus ?? "none"} />
      {session?.isAdmin ? <PasswordResetCard email={student.email} /> : null}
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
