"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AskOfficerStep, GRADE_OPTIONS, OfficerTypeStep, RolePickerStep, type OfficerStep,
} from "@/components/student/officer-flow";
import type { GradeLevel, OfficerRole, OfficerScope } from "@/lib/types";
import { completeStudentProfile } from "./actions";

// Same step machine and officer-routing branch as RegisterWizard
// (src/app/(site)/login/register-wizard.tsx, sharing
// src/components/student/officer-flow.tsx) minus the fields this student
// already has — no name/email/password, since they're already signed in.
type Step = "profile" | OfficerStep;

export function ProfileWizard() {
  const [state, action, pending] = useActionState(completeStudentProfile, undefined);

  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);

  const [step, setStep] = useState<Step>("profile");
  const [studentId, setStudentId] = useState("");
  const [gradeLevel, setGradeLevel] = useState<GradeLevel | "">("");
  const [asbPeriod, setAsbPeriod] = useState("");
  const [officerScope, setOfficerScope] = useState<OfficerScope>("none");
  const [officerRole, setOfficerRole] = useState<OfficerRole | "">("");
  const [profileError, setProfileError] = useState<string | null>(null);

  function submit(overrides: { officerScope: OfficerScope; officerRole: OfficerRole | null }) {
    const formData = new FormData();
    formData.set("studentId", studentId);
    formData.set("gradeLevel", String(gradeLevel));
    formData.set("asbPeriod", asbPeriod);
    formData.set("officerScope", overrides.officerScope);
    formData.set("officerRole", overrides.officerRole ?? "");
    startTransition(() => {
      action(formData);
    });
  }

  function handleProfileNext() {
    if (!gradeLevel) return setProfileError("Select your grade.");
    if (!studentId.trim()) return setProfileError("Enter your student ID.");
    if (!asbPeriod.trim()) return setProfileError("Enter your ASB period.");
    setProfileError(null);
    setStep("ask_officer");
  }

  return (
    <div className="flex flex-col gap-3">
      {step === "profile" && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wel-grade">Grade</Label>
            <Select value={String(gradeLevel)} onValueChange={(v) => setGradeLevel(Number(v) as GradeLevel)}>
              <SelectTrigger id="wel-grade" className="w-full">
                <SelectValue placeholder="Select grade">
                  {gradeLevel ? GRADE_OPTIONS.find((g) => g.value === gradeLevel)?.label : "Select grade"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {GRADE_OPTIONS.map((g) => (
                  <SelectItem key={g.value} value={String(g.value)}>{g.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wel-student-id">Student ID</Label>
            <Input id="wel-student-id" value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="123456" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wel-period">ASB period</Label>
            <Input id="wel-period" value={asbPeriod} onChange={(e) => setAsbPeriod(e.target.value)} placeholder="Period 4" />
          </div>
          {profileError ? <p className="text-xs text-destructive">{profileError}</p> : null}
          <Button type="button" onClick={handleProfileNext} className="mt-1">Next</Button>
        </>
      )}

      {step === "ask_officer" && (
        <AskOfficerStep
          pending={pending}
          pendingLabel="Saving…"
          onNo={() => submit({ officerScope: "none", officerRole: null })}
          onYes={() => setStep("officer_type")}
          onBack={() => setStep("profile")}
        />
      )}

      {step === "officer_type" && (
        <OfficerTypeStep
          onPick={(scope) => { setOfficerScope(scope); setOfficerRole(""); setStep("role_picker"); }}
          onBack={() => setStep("ask_officer")}
        />
      )}

      {step === "role_picker" && (
        <RolePickerStep
          officerScope={officerScope}
          officerRole={officerRole}
          setOfficerRole={setOfficerRole}
          pending={pending}
          submitLabel="Finish"
          pendingLabel="Saving…"
          onSubmit={() => submit({ officerScope, officerRole: officerRole || null })}
          onBack={() => setStep("officer_type")}
        />
      )}
    </div>
  );
}
