"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GRADE_LABELS, GRADE_LEVELS, type GradeLevel } from "@/lib/types";
import { setStudentGradeAction } from "@/app/admin/actions";

// A Select can't hold a null value, so "no grade on file" needs a token.
const NO_GRADE = "none";

/** The only place a student's grade level is set. Class standings read it.
 *  Shared by the hours sheet's inline row and the student detail page. */
export function GradePicker({
  email,
  name,
  gradeLevel,
  className,
}: {
  email: string;
  name: string;
  gradeLevel: GradeLevel | null;
  className?: string;
}) {
  const [pending, startTransition] = useTransition();

  function change(value: string) {
    const nextGrade = value === NO_GRADE ? null : (Number(value) as GradeLevel);
    startTransition(async () => {
      const result = await setStudentGradeAction({ email, name, gradeLevel: nextGrade });
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <Select
      value={gradeLevel ? String(gradeLevel) : NO_GRADE}
      onValueChange={(v) => change((v as string) ?? NO_GRADE)}
      disabled={pending}
    >
      <SelectTrigger size="sm" className={className ?? "h-7 w-32"} aria-label={`${gradeLevel ? GRADE_LABELS[gradeLevel] : "No grade"}, grade for ${name || email}`}>
        <SelectValue>{gradeLevel ? GRADE_LABELS[gradeLevel] : "No grade"}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_GRADE}>No grade</SelectItem>
        {GRADE_LEVELS.map((g) => (
          <SelectItem key={g} value={String(g)}>
            {GRADE_LABELS[g]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
