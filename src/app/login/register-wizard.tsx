"use client";

import { startTransition, useActionState, useState } from "react";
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
import { register } from "./actions";
import { useErrorToast } from "./login-card";

// A regular student answers 4 questions and submits — the officer branch
// (steps 2-4 below, shared with the /welcome mini wizard) only appears for
// the ~20 kids who say "yes" to it. This is the "dynamic routing" Josh
// asked for: a plain student must never see a role picker at all.
type Step = "basics" | OfficerStep;

export function RegisterWizard({ next, onStaffClick }: { next: string; onStaffClick: () => void }) {
  const [state, action, pending] = useActionState(register, undefined);
  useErrorToast(state);

  const [step, setStep] = useState<Step>("basics");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [studentId, setStudentId] = useState("");
  const [gradeLevel, setGradeLevel] = useState<GradeLevel | "">("");
  const [asbPeriod, setAsbPeriod] = useState("");
  const [officerScope, setOfficerScope] = useState<OfficerScope>("none");
  const [officerRole, setOfficerRole] = useState<OfficerRole | "">("");
  const [basicsError, setBasicsError] = useState<string | null>(null);

  function submit(overrides: { officerScope: OfficerScope; officerRole: OfficerRole | null }) {
    const formData = new FormData();
    formData.set("name", name);
    formData.set("email", email);
    formData.set("password", password);
    formData.set("next", next);
    formData.set("studentId", studentId);
    formData.set("gradeLevel", String(gradeLevel));
    formData.set("asbPeriod", asbPeriod);
    formData.set("officerScope", overrides.officerScope);
    formData.set("officerRole", overrides.officerRole ?? "");
    startTransition(() => {
      action(formData);
    });
  }

  function handleBasicsNext() {
    if (name.trim().length < 2) return setBasicsError("Enter your full name.");
    if (!gradeLevel) return setBasicsError("Select your grade.");
    if (!studentId.trim()) return setBasicsError("Enter your student ID.");
    if (!email.trim()) return setBasicsError("Enter your school email.");
    if (password.length < 8) return setBasicsError("Password must be at least 8 characters.");
    if (!asbPeriod.trim()) return setBasicsError("Enter your ASB period.");
    setBasicsError(null);
    setStep("ask_officer");
  }

  return (
    <div className="flex flex-col gap-3">
      {step === "basics" && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-name">Full name</Label>
            <Input id="wiz-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex Tran" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-grade">Grade</Label>
            <Select value={String(gradeLevel)} onValueChange={(v) => setGradeLevel(Number(v) as GradeLevel)}>
              <SelectTrigger id="wiz-grade" className="w-full">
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
            <Label htmlFor="wiz-student-id">Student ID</Label>
            <Input id="wiz-student-id" value={studentId} onChange={(e) => setStudentId(e.target.value)} placeholder="123456" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-email">School email</Label>
            <Input id="wiz-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="atran12@students.esuhsd.org" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-password">Password</Label>
            <Input id="wiz-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} maxLength={128} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-period">ASB period</Label>
            <Input id="wiz-period" value={asbPeriod} onChange={(e) => setAsbPeriod(e.target.value)} placeholder="Period 4" />
          </div>
          {basicsError ? <p className="text-xs text-destructive">{basicsError}</p> : null}
          <Button type="button" onClick={handleBasicsNext} className="mt-1">Next</Button>
          <button
            type="button"
            onClick={onStaffClick}
            className="self-start text-xs text-muted-foreground underline-offset-2 hover:underline"
          >
            Staff?
          </button>
        </>
      )}

      {step === "ask_officer" && (
        <AskOfficerStep
          pending={pending}
          pendingLabel="Creating account…"
          onNo={() => submit({ officerScope: "none", officerRole: null })}
          onYes={() => setStep("officer_type")}
          onBack={() => setStep("basics")}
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
          submitLabel="Create account"
          pendingLabel="Creating account…"
          onSubmit={() => submit({ officerScope, officerRole: officerRole || null })}
          onBack={() => setStep("officer_type")}
        />
      )}
    </div>
  );
}
