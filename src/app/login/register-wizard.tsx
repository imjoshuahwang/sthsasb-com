"use client";

import { startTransition, useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { StudentIdInput } from "@/components/ui/student-id-input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AskOfficerStep, GRADE_OPTIONS, OfficerTypeStep, RolePickerStep, type OfficerStep,
} from "@/components/student/officer-flow";
import type { GradeLevel, OfficerRole, OfficerScope } from "@/lib/types";
import { useShake } from "@/lib/use-shake";
import { register } from "./actions";
import { useErrorToast } from "./login-card";

// A regular student answers 4 questions and submits — the officer branch
// (steps 2-4 below, shared with the /welcome mini wizard) only appears for
// the ~20 kids who say "yes" to it. This is the "dynamic routing" Josh
// asked for: a plain student must never see a role picker at all.
type Step = "basics" | OfficerStep;

// Left-to-right order the four steps can appear in — what tells goToStep()
// whether the incoming step is a "Next" or a "Back", so the slide direction
// (see .t-step in globals.css) always matches the button the student hit.
const STEP_ORDER: Step[] = ["basics", "ask_officer", "officer_type", "role_picker"];

export function RegisterWizard({ next, onStaffClick }: { next: string; onStaffClick: () => void }) {
  const [state, action, pending] = useActionState(register, undefined);
  const { ref: shakeRef, shake } = useShake<HTMLDivElement>();
  useErrorToast(state, shake);

  const [step, setStep] = useState<Step>("basics");
  const [stepDir, setStepDir] = useState<"fwd" | "back">("fwd");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [studentId, setStudentId] = useState("");
  const [gradeLevel, setGradeLevel] = useState<GradeLevel | "">("");
  const [asbPeriod, setAsbPeriod] = useState("");
  const [officerScope, setOfficerScope] = useState<OfficerScope>("none");
  const [officerRole, setOfficerRole] = useState<OfficerRole | "">("");
  const [basicsError, setBasicsErrorState] = useState<string | null>(null);

  function goToStep(next: Step) {
    setStepDir(STEP_ORDER.indexOf(next) >= STEP_ORDER.indexOf(step) ? "fwd" : "back");
    setStep(next);
  }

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
    // Same 8-digit shape the server enforces (actions.ts) — catch the typo
    // here instead of round-tripping a server rejection.
    if (!/^\d{8}$/.test(studentId.trim())) return setBasicsError("Student ID must be 8 digits.");
    if (!email.trim()) return setBasicsError("Enter your school email.");
    if (password.length < 8) return setBasicsError("Password must be at least 8 characters.");
    if (password !== confirmPassword) return setBasicsError("Passwords don't match.");
    if (!asbPeriod) return setBasicsError("Select your ASB period.");
    setBasicsError(null);
    goToStep("ask_officer");
  }

  /** setBasicsError, plus the shake — every early-return above is a
   *  validation failure, so give each one the percussive hint. */
  function setBasicsError(message: string | null) {
    setBasicsErrorState(message);
    if (message) shake();
  }

  return (
    <div ref={shakeRef} className="flex flex-col gap-3">
      {step === "basics" && (
        <div key="basics" className="t-step flex flex-col gap-3" data-dir={stepDir}>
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
            <Label htmlFor="wiz-student-id-0">Student ID</Label>
            <StudentIdInput id="wiz-student-id" value={studentId} onChange={setStudentId} />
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
            <Label htmlFor="wiz-confirm-password">Confirm password</Label>
            <Input
              id="wiz-confirm-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              minLength={8}
              maxLength={128}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-period">ASB period</Label>
            {/* Base UI Select: value must be defined from the very first render
                (never undefined→defined) or the trigger throws. "" is the
                defined-but-empty sentinel, same idiom as the grade Select above. */}
            <Select value={asbPeriod} onValueChange={(v) => setAsbPeriod(v ?? "")}>
              <SelectTrigger id="wiz-period" className="w-full">
                <SelectValue placeholder="Select period">
                  {asbPeriod || "Select period"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Period 5">Period 5</SelectItem>
                <SelectItem value="Period 6">Period 6</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {basicsError ? <p className="text-xs text-destructive">{basicsError}</p> : null}
          <Button type="button" onClick={handleBasicsNext} className="mt-1">Next</Button>
          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" />
            <span>or</span>
            <div className="h-px flex-1 bg-border" />
          </div>
          <Button type="button" variant="outline" onClick={onStaffClick} className="w-full">
            Click here if you&apos;re staff
          </Button>
        </div>
      )}

      {step === "ask_officer" && (
        <div key="ask_officer" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <AskOfficerStep
            pending={pending}
            pendingLabel="Creating account…"
            onNo={() => submit({ officerScope: "none", officerRole: null })}
            onYes={() => goToStep("officer_type")}
            onBack={() => goToStep("basics")}
          />
        </div>
      )}

      {step === "officer_type" && (
        <div key="officer_type" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <OfficerTypeStep
            onPick={(scope) => { setOfficerScope(scope); setOfficerRole(""); goToStep("role_picker"); }}
            onBack={() => goToStep("ask_officer")}
          />
        </div>
      )}

      {step === "role_picker" && (
        <div key="role_picker" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <RolePickerStep
            officerScope={officerScope}
            officerRole={officerRole}
            setOfficerRole={setOfficerRole}
            pending={pending}
            submitLabel="Create account"
            pendingLabel="Creating account…"
            onSubmit={() => submit({ officerScope, officerRole: officerRole || null })}
            onBack={() => goToStep("officer_type")}
          />
        </div>
      )}
    </div>
  );
}
