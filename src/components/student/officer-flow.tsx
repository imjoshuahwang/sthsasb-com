"use client";

// Shared by RegisterWizard (src/app/login/register-wizard.tsx) and the
// /welcome mini wizard (src/app/(site)/welcome/profile-wizard.tsx): the
// officer-routing branch of the step machine both wizards use.
//
// A plain student answers "No" at ask_officer and is done — the
// officer_type/role_picker steps only appear for the ~20 kids who say "Yes".
// This is the "dynamic routing" Josh asked for: a plain student must never
// see a role picker at all. Each wizard owns its own first step (name/email/
// password/grade/etc for registration; just grade/studentId/asbPeriod for
// /welcome) and hands off into this shared branch once basics are collected.
import { useState } from "react";
import { ChevronLeftIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  CLASS_OFFICER_ROLES, EXEC_BOARD_ROLES, OFFICER_ROLE_LABELS,
  type GradeLevel, type OfficerRole, type OfficerScope,
} from "@/lib/types";

export type OfficerStep = "ask_officer" | "officer_type" | "role_picker";

export const GRADE_OPTIONS: { value: GradeLevel; label: string }[] = [
  { value: 9, label: "9th grade" },
  { value: 10, label: "10th grade" },
  { value: 11, label: "11th grade" },
  { value: 12, label: "12th grade" },
];

export const ASB_PERIODS = ["Period 5", "Period 6"] as const;

const OFFICER_STEPS: OfficerStep[] = ["ask_officer", "officer_type", "role_picker"];

/** The step machine both wizards share: their own lead steps, then the officer
 *  branch. Owns step, direction (for the slide animation), scope and role. */
export function useOfficerFlow<Lead extends string>(lead: readonly Lead[]) {
  const order: (Lead | OfficerStep)[] = [...lead, ...OFFICER_STEPS];
  const [step, setStep] = useState<Lead | OfficerStep>(lead[0]);
  const [dir, setDir] = useState<"fwd" | "back">("fwd");
  const [scope, setScope] = useState<OfficerScope>("none");
  const [role, setRole] = useState<OfficerRole | "">("");

  function goTo(next: Lead | OfficerStep) {
    setDir(order.indexOf(next) >= order.indexOf(step) ? "fwd" : "back");
    setStep(next);
  }
  function pickScope(picked: "class" | "exec_board") {
    setScope(picked);
    setRole("");
    goTo("role_picker");
  }
  return { step, dir, scope, role, setRole, goTo, pickScope };
}

export function officerRoleOptions(scope: OfficerScope): OfficerRole[] {
  return scope === "class" ? CLASS_OFFICER_ROLES : EXEC_BOARD_ROLES;
}

const backLinkClassName =
  "label hit focus-ring transition-ui inline-flex items-center gap-1 self-start text-muted-foreground hover:text-foreground";

function BackLink({ onBack }: { onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} className={backLinkClassName}>
      <ChevronLeftIcon className="size-3.5" /> Back
    </button>
  );
}

export function AskOfficerStep({
  pending, pendingLabel, onNo, onYes, onBack,
}: {
  pending: boolean;
  /** Label shown on the "No" button while its submit is in flight — the two
   *  wizards submit different things ("Creating account…" vs "Saving…"). */
  pendingLabel: string;
  onNo: () => void;
  onYes: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <p className="text-sm">
        Are you a class officer? (Freshman, Sophomore, Junior, or Senior Class Officer)
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={onNo} loading={pending}>
          {pending ? pendingLabel : "No"}
        </Button>
        <Button type="button" className="flex-1" onClick={onYes}>
          Yes
        </Button>
      </div>
      <BackLink onBack={onBack} />
    </>
  );
}

export function OfficerTypeStep({
  onPick, onBack,
}: {
  onPick: (scope: "class" | "exec_board") => void;
  onBack: () => void;
}) {
  return (
    <>
      <p className="text-sm">Class officer or Exec Board?</p>
      <div className="flex gap-2">
        <Button type="button" variant="outline" className="flex-1" onClick={() => onPick("class")}>
          Class officer
        </Button>
        <Button type="button" variant="outline" className="flex-1" onClick={() => onPick("exec_board")}>
          Exec Board
        </Button>
      </div>
      <BackLink onBack={onBack} />
    </>
  );
}

export function RolePickerStep({
  officerScope, officerRole, setOfficerRole, pending, submitLabel, pendingLabel, onSubmit, onBack,
}: {
  officerScope: OfficerScope;
  officerRole: OfficerRole | "";
  setOfficerRole: (role: OfficerRole | "") => void;
  pending: boolean;
  submitLabel: string;
  pendingLabel: string;
  onSubmit: () => void;
  onBack: () => void;
}) {
  const roleOptions = officerRoleOptions(officerScope);

  return (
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
        disabled={!officerRole}
        loading={pending}
        onClick={onSubmit}
      >
        {pending ? pendingLabel : submitLabel}
      </Button>
      <BackLink onBack={onBack} />
    </>
  );
}
