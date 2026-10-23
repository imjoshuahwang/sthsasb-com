"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { setGradeBandsAction } from "@/app/admin/settings/actions";
import { MAX_GRADE_BANDS, validateGradeBands, type GradeBand } from "@/lib/data/core/grade-forecast";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

type Row = { hours: string; letter: string };

/** Staff edit of the hours-to-grade bands behind the forecast line on /. Lowest band first. */
export function GradeBandsCard({ bands }: { bands: GradeBand[] }) {
  const [rows, setRows] = useState<Row[]>(bands.map((b) => ({ hours: String(b.min_hours), letter: b.letter })));
  const [formError, setFormError] = useState<string | null>(null);
  const { pending, run } = useAdminAction();

  const edit = (i: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    if (formError) setFormError(null);
  };

  function submit() {
    const parsed = rows.map((r) => ({ min_hours: r.hours.trim() === "" ? Number.NaN : Number(r.hours), letter: r.letter }));
    try {
      validateGradeBands(parsed);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Those grade bands aren't valid.");
      return;
    }
    setFormError(null);
    void run(() => setGradeBandsAction(parsed)).then((result) => {
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Grade bands saved.");
    });
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-3">
      <FormErrorSummary id="grade-bands-error" error={formError} />
      <ul className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <li key={i} className="flex items-end gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`band-hours-${i}`} className="text-xs">Hours from</Label>
              <Input
                id={`band-hours-${i}`}
                type="number"
                inputMode="decimal"
                min={0}
                max={500}
                value={row.hours}
                aria-describedby="grade-bands-error"
                onChange={(e) => edit(i, { hours: e.target.value })}
                className="h-8 w-24"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`band-letter-${i}`} className="text-xs">Grade</Label>
              <Input
                id={`band-letter-${i}`}
                maxLength={3}
                value={row.letter}
                aria-describedby="grade-bands-error"
                onChange={(e) => edit(i, { letter: e.target.value })}
                className="h-8 w-16"
              />
            </div>
            <Button size="sm" variant="ghost" type="button" aria-label={`Remove band ${i + 1}`} onClick={() => { setRows((rs) => rs.filter((_, j) => j !== i)); setFormError(null); }}>
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant="outline"
          type="button"
          disabled={rows.length >= MAX_GRADE_BANDS}
          onClick={() => setRows((rs) => [...rs, { hours: "", letter: "" }])}
        >
          Add band
        </Button>
        <Button size="sm" type="submit" loading={pending} data-motion="submit-pending">
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
