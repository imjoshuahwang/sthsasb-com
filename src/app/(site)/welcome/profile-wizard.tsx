"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { Label } from "@/components/ui/label";
import { StudentIdInput } from "@/components/ui/student-id-input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  ASB_PERIODS, AskOfficerStep, GRADE_OPTIONS, OfficerTypeStep, RolePickerStep, useOfficerFlow,
} from "@/components/student/officer-flow";
import type { GradeLevel, OfficerRole, OfficerScope } from "@/lib/types";
import { completeStudentProfile } from "./actions";

// Same step machine and officer branch as RegisterWizard (useOfficerFlow in
// src/components/student/officer-flow.tsx), minus the fields this student
// already has. Three steps: profile, officer question, officer role.
const STEP_NUMBER = { profile: 1, ask_officer: 2, officer_type: 3, role_picker: 3 } as const;

/** Mirrors parseStudentProfile (src/app/login/auth-helpers.ts, server-only
 *  because it sits beside next/headers); the action re-validates anyway. */
function validateProfileFields(gradeLevel: GradeLevel | "", studentId: string, asbPeriod: string): string | null {
  if (!gradeLevel) return "Select your grade level.";
  if (!/^\d{8}$/.test(studentId.trim())) return "Student ID must be 8 digits.";
  if (!asbPeriod) return "Select your ASB period.";
  return null;
}

export function ProfileWizard() {
  const [state, action, pending] = useActionState(completeStudentProfile, undefined);

  useEffect(() => {
    if (state?.error) toast.error(state.error);
  }, [state]);

  const flow = useOfficerFlow<"profile">(["profile"]);
  const { step, dir, goTo } = flow;
  const [studentId, setStudentId] = useState("");
  const [gradeLevel, setGradeLevel] = useState<GradeLevel | "">("");
  const [asbPeriod, setAsbPeriod] = useState("");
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
    const message = validateProfileFields(gradeLevel, studentId, asbPeriod);
    setProfileError(message);
    if (!message) goTo("ask_officer");
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="label text-muted-foreground">Step {STEP_NUMBER[step]} of 3</p>

      {step === "profile" && (
        <div key="profile" className="t-step flex flex-col gap-4" data-dir={dir}>
          <FormErrorSummary error={profileError} id="welcome-profile-error" focusOnError={false} />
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
            <Label htmlFor="wel-student-id-0">Student ID</Label>
            <StudentIdInput id="wel-student-id" value={studentId} onChange={setStudentId} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wel-period">ASB period</Label>
            <Select value={asbPeriod} onValueChange={(v) => setAsbPeriod(v ?? "")}>
              <SelectTrigger id="wel-period" className="w-full">
                <SelectValue placeholder="Select period">{asbPeriod || "Select period"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ASB_PERIODS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button type="button" onClick={handleProfileNext} className="mt-1">Next</Button>
        </div>
      )}

      {step === "ask_officer" && (
        <div key="ask_officer" className="t-step flex flex-col gap-4" data-dir={dir}>
          <AskOfficerStep
            pending={pending}
            pendingLabel="Saving…"
            onNo={() => submit({ officerScope: "none", officerRole: null })}
            onYes={() => goTo("officer_type")}
            onBack={() => goTo("profile")}
          />
        </div>
      )}

      {step === "officer_type" && (
        <div key="officer_type" className="t-step flex flex-col gap-4" data-dir={dir}>
          <OfficerTypeStep onPick={flow.pickScope} onBack={() => goTo("ask_officer")} />
        </div>
      )}

      {step === "role_picker" && (
        <div key="role_picker" className="t-step flex flex-col gap-4" data-dir={dir}>
          <RolePickerStep
            officerScope={flow.scope}
            officerRole={flow.role}
            setOfficerRole={flow.setRole}
            pending={pending}
            submitLabel="Finish"
            pendingLabel="Saving…"
            onSubmit={() => submit({ officerScope: flow.scope, officerRole: flow.role || null })}
            onBack={() => goTo("officer_type")}
          />
        </div>
      )}
    </div>
  );
}
