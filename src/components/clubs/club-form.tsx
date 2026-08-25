"use client";

import { useActionState, useState } from "react";
import { submitClubForm } from "@/app/clubs/actions";
import {
  initialClubFormState,
  type ClubFormFields,
} from "@/app/clubs/club-form-schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

type Field = {
  name: ClubFormFields;
  label: string;
  required?: boolean;
  placeholder?: string;
  type?: string;
  autoComplete?: string;
};

const FIELDS: Field[] = [
  { name: "clubName", label: "Club name", required: true, placeholder: "e.g. Robotics Club" },
  { name: "advisor1", label: "Advisor #1", required: true, placeholder: "Full name" },
  { name: "advisor2", label: "Advisor #2", placeholder: "Full name (if any)" },
  { name: "presidentName", label: "President name", required: true, placeholder: "Full name" },
  { name: "presidentPhone", label: "President phone", required: true, placeholder: "(408) 555-0100", type: "tel" },
  { name: "presidentEmail", label: "President email", required: true, placeholder: "name@students.esuhsd.org", type: "email" },
  { name: "clubEmail", label: "Club email", placeholder: "optional — a shared club inbox", type: "email" },
  { name: "socialHandle", label: "Social media handle", placeholder: "optional — @yourclub" },
  { name: "meetingSchedule", label: "Meeting days & times", required: true, placeholder: "e.g. Every other Wednesday at lunch" },
  { name: "meetingLocation", label: "Meeting location", required: true, placeholder: "e.g. Room 105" },
];

const emptyValues: Record<ClubFormFields, string> = {
  clubName: "", advisor1: "", advisor2: "", presidentName: "", presidentPhone: "",
  presidentEmail: "", clubEmail: "", socialHandle: "", meetingSchedule: "", meetingLocation: "",
};

export function ClubForm() {
  const [state, formAction, pending] = useActionState(submitClubForm, initialClubFormState);
  const [editingDuplicate, setEditingDuplicate] = useState(false);

  const values = state.values ?? emptyValues;
  const showDuplicateGate = state.status === "duplicate" && !editingDuplicate;

  if (showDuplicateGate) {
    return (
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Already filed</CardTitle>
          <CardDescription>
            &ldquo;{state.duplicateClubName}&rdquo; already has a {"2026-27"} filing on
            record.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            You can still submit this as an update — it&apos;s allowed, and the newest
            submission is the one ASB uses. Or go back and change what you entered first.
          </p>
          <form action={formAction} className="flex flex-wrap gap-3">
            {FIELDS.map((field) => (
              <input key={field.name} type="hidden" name={field.name} value={values[field.name]} />
            ))}
            <input type="hidden" name="confirmUpdate" value="true" />
            <Button type="submit" disabled={pending}>
              {pending ? "Filing update…" : "Yes, file this as our update"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setEditingDuplicate(true)}>
              Edit details instead
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-6">
      <input type="hidden" name="confirmUpdate" value="false" />
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {FIELDS.map((field) => {
          const error = state.status === "error" ? state.errors?.[field.name] : undefined;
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
                aria-invalid={error ? true : undefined}
              />
              {error && <p className="text-sm text-destructive">{error}</p>}
            </div>
          );
        })}
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? "Submitting…" : "Submit club information"}
        </Button>
        <p className="text-xs text-muted-foreground">* required</p>
      </div>
    </form>
  );
}
