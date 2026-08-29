"use client";

import { startTransition, useActionState, useState } from "react";
import { ChevronLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, OFFICER_ROLE_LABELS,
  type GradeLevel, type OfficerRole, type OfficerScope,
} from "@/lib/types";
import { register } from "./actions";
import { useErrorToast } from "./login-card";

// A regular student answers 4 questions and submits — the officer branch
// (steps 2-4 below) only appears for the ~20 kids who say "yes" to it. This
// is the "dynamic routing" Josh asked for: a plain student must never see a
// role picker at all.
type Step = "basics" | "ask_officer" | "officer_type" | "role_picker";

const GRADE_OPTIONS: { value: GradeLevel; label: string }[] = [
  { value: 9, label: "9th grade" },
  { value: 10, label: "10th grade" },
  { value: 11, label: "11th grade" },
  { value: 12, label: "12th grade" },
];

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

  const roleOptions = officerScope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;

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
        <>
          <p className="text-sm">Are you in Executive Council or a class officer?</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => submit({ officerScope: "none", officerRole: null })}
              disabled={pending}
            >
              {pending ? "Creating account…" : "No"}
            </Button>
            <Button type="button" className="flex-1" onClick={() => setStep("officer_type")}>
              Yes
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setStep("basics")}
            className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:underline"
          >
            <ChevronLeftIcon className="size-3.5" /> Back
          </button>
        </>
      )}

      {step === "officer_type" && (
        <>
          <p className="text-sm">Class officer or Exec Board?</p>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => { setOfficerScope("class"); setOfficerRole(""); setStep("role_picker"); }}
            >
              Class officer
            </Button>
            <Button
              type="button"
              variant="outline"
              className="flex-1"
              onClick={() => { setOfficerScope("exec_board"); setOfficerRole(""); setStep("role_picker"); }}
            >
              Exec Board
            </Button>
          </div>
          <button
            type="button"
            onClick={() => setStep("ask_officer")}
            className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:underline"
          >
            <ChevronLeftIcon className="size-3.5" /> Back
          </button>
        </>
      )}

      {step === "role_picker" && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-role">
              {officerScope === "class" ? "Class officer role" : "Exec Board role"}
            </Label>
            <Select value={officerRole} onValueChange={(v) => setOfficerRole(v as OfficerRole)}>
              <SelectTrigger id="wiz-role" className="w-full">
                <SelectValue placeholder="Select role">
                  {officerRole ? OFFICER_ROLE_LABELS[officerRole] : "Select role"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {roleOptions.map((r) => (
                  <SelectItem key={r} value={r}>{OFFICER_ROLE_LABELS[r]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button
            type="button"
            className="mt-1"
            disabled={!officerRole || pending}
            onClick={() => submit({ officerScope, officerRole: officerRole || null })}
          >
            {pending ? "Creating account…" : "Create account"}
          </Button>
          <button
            type="button"
            onClick={() => setStep("officer_type")}
            className="inline-flex items-center gap-1 self-start text-xs text-muted-foreground hover:underline"
          >
            <ChevronLeftIcon className="size-3.5" /> Back
          </button>
        </>
      )}
    </div>
  );
}
