"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GRADE_LABELS, GRADE_LEVELS, CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, OFFICER_ROLE_LABELS, type OfficerRole, type OfficerScope, type StudentProfile } from "@/lib/types";
import { saveStudentProfileAction } from "@/app/admin/students/actions";

const NONE = "none";

/** Staff-editable registration settings live beside the student's hours so
 * corrections do not require impersonating the student or touching the DB. */
export function StudentProfileCard({
  email, name, profile,
}: { email: string; name: string; profile: StudentProfile | null }) {
  const [pending, startTransition] = useTransition();
  const [gradeLevel, setGradeLevel] = useState(profile?.gradeLevel ? String(profile.gradeLevel) : NONE);
  const [studentId, setStudentId] = useState(profile?.studentId ?? "");
  const [asbPeriod, setAsbPeriod] = useState(profile?.asbPeriod ?? "");
  const [officerScope, setOfficerScope] = useState<OfficerScope>(profile?.officerScope ?? "none");
  const [officerRole, setOfficerRole] = useState<OfficerRole | "">(profile?.officerRole ?? "");
  const roles = officerScope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;

  function save() {
    startTransition(async () => {
      const result = await saveStudentProfileAction({
        email, name, gradeLevel: gradeLevel === NONE ? null : Number(gradeLevel),
        studentId: studentId || null, asbPeriod: asbPeriod || null, officerScope,
        officerRole: officerScope === NONE ? null : (officerRole || null) as OfficerRole | null,
      });
      if (!result.ok) toast.error(result.error);
      else toast.success("Student settings saved.");
    });
  }

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-border bg-card p-4">
      <div>
        <h3 className="text-sm font-medium text-foreground">Student settings</h3>
        <p className="text-xs text-muted-foreground">Staff can correct registration details here.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5"><Label htmlFor="student-grade">Grade</Label>
          <Select value={gradeLevel} onValueChange={(value) => setGradeLevel(value ?? NONE)}><SelectTrigger id="student-grade"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value={NONE}>No grade</SelectItem>{GRADE_LEVELS.map((grade) => <SelectItem key={grade} value={String(grade)}>{GRADE_LABELS[grade]}</SelectItem>)}
          </SelectContent></Select>
        </div>
        <div className="grid gap-1.5"><Label htmlFor="student-id">Student ID</Label><Input id="student-id" value={studentId} onChange={(event) => setStudentId(event.target.value)} inputMode="numeric" maxLength={8} /></div>
        <div className="grid gap-1.5"><Label htmlFor="student-period">ASB period</Label><Input id="student-period" value={asbPeriod} onChange={(event) => setAsbPeriod(event.target.value)} placeholder="e.g. Period 5" /></div>
        <div className="grid gap-1.5"><Label htmlFor="officer-scope">Officer setting</Label>
          <Select value={officerScope} onValueChange={(value) => { const next = (value ?? NONE) as OfficerScope; setOfficerScope(next); setOfficerRole(""); }}><SelectTrigger id="officer-scope"><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value="none">Not an officer</SelectItem><SelectItem value="class">Class officer</SelectItem><SelectItem value="exec_board">Executive board</SelectItem>
          </SelectContent></Select>
        </div>
        {officerScope !== NONE && <div className="grid gap-1.5 sm:col-span-2"><Label htmlFor="officer-role">Officer role</Label>
          <Select value={officerRole} onValueChange={(value) => setOfficerRole((value ?? "") as OfficerRole)}><SelectTrigger id="officer-role"><SelectValue placeholder="Choose a role" /></SelectTrigger><SelectContent>
            {roles.map((role) => <SelectItem key={role} value={role}>{OFFICER_ROLE_LABELS[role]}</SelectItem>)}
          </SelectContent></Select>
        </div>}
      </div>
      <div><Button size="sm" onClick={save} disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button></div>
    </section>
  );
}
