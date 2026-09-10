"use client";

import { startTransition, useActionState, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { FormErrorSummary } from "@/components/ui/form-feedback";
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
import { register, type AuthActionState } from "./actions";

type Step = "basics" | OfficerStep;
type BasicsField = "name" | "grade" | "studentId" | "email" | "password" | "confirmPassword" | "asbPeriod";
type BasicsError = { field: BasicsField | null; message: string; resultId?: number };

const serverResultIds = new WeakMap<object, number>();
let nextServerResultId = 1;

function serverResultId(state: AuthActionState): number {
  if (!state) return 0;
  const existing = serverResultIds.get(state);
  if (existing) return existing;
  const id = nextServerResultId++;
  serverResultIds.set(state, id);
  return id;
}

export const STEP_ORDER: Step[] = ["basics", "ask_officer", "officer_type", "role_picker"];
export const BASICS_ERROR_SUMMARY_ID = "registration-basics-error";
export const BASICS_FIELD_IDS: Record<Exclude<BasicsField, "studentId">, string> & { studentId: string } = {
  name: "wiz-name",
  grade: "wiz-grade",
  studentId: "wiz-student-id-0",
  email: "wiz-email",
  password: "wiz-password",
  confirmPassword: "wiz-confirm-password",
  asbPeriod: "wiz-period",
};

export function validateBasics({
  name, gradeLevel, studentId, email, password, confirmPassword, asbPeriod,
}: {
  name: string;
  gradeLevel: GradeLevel | "";
  studentId: string;
  email: string;
  password: string;
  confirmPassword: string;
  asbPeriod: string;
}): BasicsError | null {
  if (name.trim().length < 2) return { field: "name", message: "Enter your full name." };
  if (!gradeLevel) return { field: "grade", message: "Select your grade." };
  if (!/^\d{8}$/.test(studentId.trim())) return { field: "studentId", message: "Student ID must be 8 digits." };
  if (!email.trim()) return { field: "email", message: "Enter your school email." };
  if (password.length < 8) return { field: "password", message: "Password must be at least 8 characters." };
  if (password !== confirmPassword) return { field: "confirmPassword", message: "Passwords don't match." };
  if (!asbPeriod) return { field: "asbPeriod", message: "Select your ASB period." };
  return null;
}

export function registrationErrorField(message: string): BasicsField | null {
  const error = message.toLowerCase();
  if (error.includes("full name")) return "name";
  if (error.includes("grade")) return "grade";
  if (error.includes("student id")) return "studentId";
  if (error.includes("email")) return "email";
  if (error.includes("password")) return "password";
  if (error.includes("asb period")) return "asbPeriod";
  return null;
}

export function RegisterWizard({ next, onStaffClick }: { next: string; onStaffClick: () => void }) {
  const [state, action, pending] = useActionState(register, undefined);
  const { ref: shakeRef, shake } = useShake<HTMLDivElement>();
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
  const [basicsError, setBasicsError] = useState<BasicsError | null>(null);
  const [dismissedServerResult, setDismissedServerResult] = useState<AuthActionState>(undefined);

  const serverError = state === dismissedServerResult ? null : state?.error ?? null;
  const error = useMemo(() => basicsError ?? (serverError ? {
    field: registrationErrorField(serverError), message: serverError, resultId: serverResultId(state),
  } : null), [basicsError, serverError, state]);

  const visibleStep = error?.field ? "basics" : step;

  useEffect(() => {
    const field = error?.field;
    if (!field || visibleStep !== "basics") return;
    const frame = requestAnimationFrame(() => document.getElementById(BASICS_FIELD_IDS[field])?.focus());
    return () => cancelAnimationFrame(frame);
  }, [error, visibleStep]);

  function goToStep(nextStep: Step) {
    setStepDir(STEP_ORDER.indexOf(nextStep) >= STEP_ORDER.indexOf(step) ? "fwd" : "back");
    setStep(nextStep);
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
    const validationError = validateBasics({ name, gradeLevel, studentId, email, password, confirmPassword, asbPeriod });
    if (validationError) {
      setBasicsError(validationError);
      shake();
      return;
    }
    setBasicsError(null);
    goToStep("ask_officer");
  }

  function clearFieldError(field: BasicsField) {
    if (basicsError?.field === field) setBasicsError(null);
    if (serverError) {
      setDismissedServerResult(state);
      setStep("basics");
    }
  }

  const describes = (field: BasicsField) => error?.field === field ? BASICS_ERROR_SUMMARY_ID : undefined;
  const invalid = (field: BasicsField) => error?.field === field || undefined;

  return (
    <div ref={shakeRef} className="flex flex-col gap-3">
      {visibleStep === "basics" && (
        <div key="basics" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <FormErrorSummary key={error?.resultId ?? 0} error={error?.message ?? null} id={BASICS_ERROR_SUMMARY_ID} focusOnError={false} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-name">Full name</Label>
            <Input id="wiz-name" value={name} onChange={(e) => { clearFieldError("name"); setName(e.target.value); }} aria-invalid={invalid("name")} aria-describedby={describes("name")} placeholder="Alex Tran" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-grade">Grade</Label>
            <Select value={String(gradeLevel)} onValueChange={(v) => { clearFieldError("grade"); setGradeLevel(Number(v) as GradeLevel); }}>
              <SelectTrigger id="wiz-grade" className="w-full" aria-invalid={invalid("grade")} aria-describedby={describes("grade")}>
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
            <StudentIdInput id="wiz-student-id" value={studentId} onChange={(value) => { clearFieldError("studentId"); setStudentId(value); }} errorDescriptionId={describes("studentId")} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-email">School email</Label>
            <Input id="wiz-email" type="email" value={email} onChange={(e) => { clearFieldError("email"); setEmail(e.target.value); }} aria-invalid={invalid("email")} aria-describedby={describes("email")} placeholder="atran12@students.esuhsd.org" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-password">Password</Label>
            <Input id="wiz-password" type="password" value={password} onChange={(e) => { clearFieldError("password"); setPassword(e.target.value); }} aria-invalid={invalid("password")} aria-describedby={describes("password")} minLength={8} maxLength={128} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-confirm-password">Confirm password</Label>
            <Input id="wiz-confirm-password" type="password" value={confirmPassword} onChange={(e) => { clearFieldError("confirmPassword"); setConfirmPassword(e.target.value); }} aria-invalid={invalid("confirmPassword")} aria-describedby={describes("confirmPassword")} minLength={8} maxLength={128} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-period">ASB period</Label>
            <Select value={asbPeriod} onValueChange={(v) => { clearFieldError("asbPeriod"); setAsbPeriod(v ?? ""); }}>
              <SelectTrigger id="wiz-period" className="w-full" aria-invalid={invalid("asbPeriod")} aria-describedby={describes("asbPeriod")}>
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

      {visibleStep === "ask_officer" && (
        <div key="ask_officer" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <FormErrorSummary key={error?.resultId ?? 0} error={error?.field ? null : error?.message ?? null} id={BASICS_ERROR_SUMMARY_ID} focusOnError />
          <AskOfficerStep
            pending={pending}
            pendingLabel="Creating account…"
            onNo={() => submit({ officerScope: "none", officerRole: null })}
            onYes={() => goToStep("officer_type")}
            onBack={() => goToStep("basics")}
          />
        </div>
      )}

      {visibleStep === "officer_type" && (
        <div key="officer_type" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <FormErrorSummary key={error?.resultId ?? 0} error={error?.field ? null : error?.message ?? null} id={BASICS_ERROR_SUMMARY_ID} focusOnError />
          <OfficerTypeStep
            onPick={(scope) => { setOfficerScope(scope); setOfficerRole(""); goToStep("role_picker"); }}
            onBack={() => goToStep("ask_officer")}
          />
        </div>
      )}

      {visibleStep === "role_picker" && (
        <div key="role_picker" className="t-step flex flex-col gap-3" data-dir={stepDir}>
          <FormErrorSummary key={error?.resultId ?? 0} error={error?.field ? null : error?.message ?? null} id={BASICS_ERROR_SUMMARY_ID} focusOnError />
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
