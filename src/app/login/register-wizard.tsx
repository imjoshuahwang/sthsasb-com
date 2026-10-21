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
  ASB_PERIODS, AskOfficerStep, GRADE_OPTIONS, OfficerTypeStep, RolePickerStep, useOfficerFlow,
  type OfficerStep,
} from "@/components/student/officer-flow";
import type { GradeLevel, OfficerRole, OfficerScope } from "@/lib/types";
import { useShake } from "@/lib/use-shake";
import { register, type AuthActionState } from "./actions";

type LeadStep = "account" | "profile";
type Step = LeadStep | OfficerStep;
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

const LEAD_STEPS: LeadStep[] = ["account", "profile"];
export const TOTAL_STEPS = 4;
/** Account and profile are steps 1 and 2; the officer branch is 3 (ask) then 4. */
export const STEP_NUMBER: Record<Step, number> = {
  account: 1, profile: 2, ask_officer: 3, officer_type: 4, role_picker: 4,
};
const ACCOUNT_FIELDS: BasicsField[] = ["email", "password", "confirmPassword"];

export const BASICS_ERROR_SUMMARY_ID = "registration-basics-error";
export const BASICS_FIELD_IDS: Record<BasicsField, string> = {
  name: "wiz-name",
  grade: "wiz-grade",
  studentId: "wiz-student-id-0",
  email: "wiz-email",
  password: "wiz-password",
  confirmPassword: "wiz-confirm-password",
  asbPeriod: "wiz-period",
};

/** Step 1: the school-domain check lives here so a wrong address fails first. */
export function validateAccount(
  { email, password, confirmPassword }: { email: string; password: string; confirmPassword: string },
  studentDomain: string,
): BasicsError | null {
  const address = email.trim().toLowerCase();
  if (!address) return { field: "email", message: "Enter your school email." };
  if (!address.endsWith(`@${studentDomain}`)) {
    return { field: "email", message: `Use your school email ending in @${studentDomain}.` };
  }
  if (password.length < 8) return { field: "password", message: "Password must be at least 8 characters." };
  if (password !== confirmPassword) return { field: "confirmPassword", message: "Passwords don't match." };
  return null;
}

export function validateProfile({
  name, gradeLevel, studentId, asbPeriod,
}: { name: string; gradeLevel: GradeLevel | ""; studentId: string; asbPeriod: string }): BasicsError | null {
  if (name.trim().length < 2) return { field: "name", message: "Enter your full name." };
  if (!gradeLevel) return { field: "grade", message: "Select your grade." };
  if (!/^\d{8}$/.test(studentId.trim())) return { field: "studentId", message: "Student ID must be 8 digits." };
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

const quietLink = "label hit focus-ring transition-ui self-start text-muted-foreground hover:text-foreground";

export function StepCounter({ step }: { step: Step }) {
  return <p className="label text-muted-foreground">Step {STEP_NUMBER[step]} of {TOTAL_STEPS}</p>;
}

/** studentDomain comes from the server (allowedStudentDomain); a client hint only, the action is still the gate. */
export function RegisterWizard({ next, studentDomain, onStaffClick }: { next: string; studentDomain: string; onStaffClick: () => void }) {
  const [state, action, pending] = useActionState(register, undefined);
  const { ref: shakeRef, shake } = useShake<HTMLDivElement>();
  const flow = useOfficerFlow<LeadStep>(LEAD_STEPS);
  const { step, dir: stepDir, goTo: goToStep } = flow;
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [studentId, setStudentId] = useState("");
  const [gradeLevel, setGradeLevel] = useState<GradeLevel | "">("");
  const [asbPeriod, setAsbPeriod] = useState("");
  const [basicsError, setBasicsError] = useState<BasicsError | null>(null);
  const [dismissedServerResult, setDismissedServerResult] = useState<AuthActionState>(undefined);

  const serverError = state === dismissedServerResult ? null : state?.error ?? null;
  const error = useMemo(() => basicsError ?? (serverError ? {
    field: registrationErrorField(serverError), message: serverError, resultId: serverResultId(state),
  } : null), [basicsError, serverError, state]);

  const visibleStep: Step = error?.field ? (ACCOUNT_FIELDS.includes(error.field) ? "account" : "profile") : step;

  useEffect(() => {
    const field = error?.field;
    if (!field) return;
    const frame = requestAnimationFrame(() => document.getElementById(BASICS_FIELD_IDS[field])?.focus());
    return () => cancelAnimationFrame(frame);
  }, [error]);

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

  function advance(validationError: BasicsError | null, to: Step) {
    if (validationError) {
      setBasicsError(validationError);
      shake();
      return;
    }
    setBasicsError(null);
    goToStep(to);
  }

  function clearFieldError(field: BasicsField) {
    if (basicsError?.field === field) setBasicsError(null);
    if (serverError) {
      setDismissedServerResult(state);
      goToStep(ACCOUNT_FIELDS.includes(field) ? "account" : "profile");
    }
  }

  const describes = (field: BasicsField) => error?.field === field ? BASICS_ERROR_SUMMARY_ID : undefined;
  const invalid = (field: BasicsField) => error?.field === field || undefined;
  const summary = (onFieldStep: boolean) => (
    <FormErrorSummary
      key={error?.resultId ?? 0}
      error={!onFieldStep && error?.field ? null : error?.message ?? null}
      id={BASICS_ERROR_SUMMARY_ID}
      focusOnError={!onFieldStep}
    />
  );

  return (
    <div ref={shakeRef} className="flex flex-col gap-4">
      <StepCounter step={visibleStep} />

      {visibleStep === "account" && (
        <div key="account" className="t-step flex flex-col gap-4" data-dir={stepDir}>
          {summary(true)}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-email">School email</Label>
            <Input id="wiz-email" type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { clearFieldError("email"); setEmail(e.target.value); }} aria-invalid={invalid("email")} aria-describedby={describes("email")} placeholder={`atran12@${studentDomain}`} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-password">Password</Label>
            <Input id="wiz-password" type="password" autoComplete="new-password" value={password} onChange={(e) => { clearFieldError("password"); setPassword(e.target.value); }} aria-invalid={invalid("password")} aria-describedby={describes("password")} minLength={8} maxLength={128} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-confirm-password">Confirm password</Label>
            <Input id="wiz-confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => { clearFieldError("confirmPassword"); setConfirmPassword(e.target.value); }} aria-invalid={invalid("confirmPassword")} aria-describedby={describes("confirmPassword")} minLength={8} maxLength={128} />
          </div>
          <Button type="button" onClick={() => advance(validateAccount({ email, password, confirmPassword }, studentDomain), "profile")} className="mt-1">Next</Button>
          <button type="button" onClick={onStaffClick} className={quietLink}>
            Staff? Sign up here
          </button>
        </div>
      )}

      {visibleStep === "profile" && (
        <div key="profile" className="t-step flex flex-col gap-4" data-dir={stepDir}>
          {summary(true)}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wiz-name">Full name</Label>
            <Input id="wiz-name" autoComplete="name" value={name} onChange={(e) => { clearFieldError("name"); setName(e.target.value); }} aria-invalid={invalid("name")} aria-describedby={describes("name")} placeholder="Alex Tran" />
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
            <Label htmlFor="wiz-period">ASB period</Label>
            <Select value={asbPeriod} onValueChange={(v) => { clearFieldError("asbPeriod"); setAsbPeriod(v ?? ""); }}>
              <SelectTrigger id="wiz-period" className="w-full" aria-invalid={invalid("asbPeriod")} aria-describedby={describes("asbPeriod")}>
                <SelectValue placeholder="Select period">
                  {asbPeriod || "Select period"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {ASB_PERIODS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button type="button" onClick={() => advance(validateProfile({ name, gradeLevel, studentId, asbPeriod }), "ask_officer")} className="mt-1">Next</Button>
          <button type="button" onClick={() => goToStep("account")} className={quietLink}>
            &larr; Back
          </button>
        </div>
      )}

      {visibleStep === "ask_officer" && (
        <div key="ask_officer" className="t-step flex flex-col gap-4" data-dir={stepDir}>
          {summary(false)}
          <AskOfficerStep
            pending={pending}
            pendingLabel="Creating account…"
            onNo={() => submit({ officerScope: "none", officerRole: null })}
            onYes={() => goToStep("officer_type")}
            onBack={() => goToStep("profile")}
          />
        </div>
      )}

      {visibleStep === "officer_type" && (
        <div key="officer_type" className="t-step flex flex-col gap-4" data-dir={stepDir}>
          {summary(false)}
          <OfficerTypeStep onPick={flow.pickScope} onBack={() => goToStep("ask_officer")} />
        </div>
      )}

      {visibleStep === "role_picker" && (
        <div key="role_picker" className="t-step flex flex-col gap-4" data-dir={stepDir}>
          {summary(false)}
          <RolePickerStep
            officerScope={flow.scope}
            officerRole={flow.role}
            setOfficerRole={flow.setRole}
            pending={pending}
            submitLabel="Create account"
            pendingLabel="Creating account…"
            onSubmit={() => submit({ officerScope: flow.scope, officerRole: flow.role || null })}
            onBack={() => goToStep("officer_type")}
          />
        </div>
      )}
    </div>
  );
}
