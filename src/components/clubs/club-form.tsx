"use client";

import { useActionState, useEffect, useState } from "react";
import { submitClubForm } from "@/app/(site)/clubs/actions";
import {
  CLUB_SCHOOL_YEAR,
  initialClubFormState,
  type ClubFormFields,
} from "@/app/(site)/clubs/club-form-schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CLUB_FIELDS, describedBy, errorId, firstErrorField } from "@/components/clubs/club-form-model";

const emptyValues: Record<ClubFormFields, string> = {
  clubName: "", advisor1: "", advisor2: "", presidentName: "", presidentPhone: "",
  presidentEmail: "", clubEmail: "", socialHandle: "", meetingSchedule: "", meetingLocation: "",
};

export function ClubForm() {
  const [state, formAction, pending] = useActionState(submitClubForm, initialClubFormState);
  const [editingDuplicate, setEditingDuplicate] = useState(false);

  const errors = state.status === "error" ? state.errors : undefined;

  // Move focus to the first invalid field so a phone user lands on the problem.
  useEffect(() => {
    const first = firstErrorField(errors);
    if (first) document.getElementById(first)?.focus();
  }, [errors]);

  const values = state.values ?? emptyValues;
  const showDuplicateGate = state.status === "duplicate" && !editingDuplicate;

  if (showDuplicateGate) {
    return (
      <div className="flex max-w-xl flex-col items-start gap-3 border-y border-border py-6">
        <h2 className="text-lg">
          &ldquo;{state.duplicateClubName}&rdquo; already filed for {CLUB_SCHOOL_YEAR}
        </h2>
        <p className="text-sm text-muted-foreground">
          A new filing would create a duplicate. Edit the details and use a different club name,
          or ask ASB staff to update the existing filing.
        </p>
        <Button type="button" variant="outline" onClick={() => setEditingDuplicate(true)}>
          Edit details
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="flex flex-col gap-6">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {CLUB_FIELDS.map((field) => {
          const error = errors?.[field.name];
          return (
            <div
              key={field.name}
              className={field.name === "clubName" ? "sm:col-span-2 flex flex-col gap-1.5" : "flex flex-col gap-1.5"}
            >
              <Label htmlFor={field.name}>
                {field.label}
                {field.required && <span className="text-primary">*</span>}
              </Label>
              <Input
                id={field.name}
                name={field.name}
                type={field.type ?? "text"}
                placeholder={field.placeholder}
                defaultValue={values[field.name]}
                autoComplete={field.autoComplete}
                inputMode={field.inputMode}
                aria-required={field.required || undefined}
                aria-invalid={error ? true : undefined}
                aria-describedby={describedBy(field.name, error)}
              />
              {error && (
                <p id={errorId(field.name)} className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <div>
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Submitting…" : "Submit"}
        </Button>
      </div>
    </form>
  );
}
