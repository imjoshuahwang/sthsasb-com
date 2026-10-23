"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { setGradingPeriodsAction } from "@/app/admin/settings/actions";
import { MAX_GRADING_PERIODS, MAX_PERIOD_NAME, MAX_PERIOD_TARGET, validateGradingPeriods, type GradingPeriod } from "@/lib/data/core/pace-line";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

type Row = { name: string; closesOn: string; target: string };

/** Staff edit of the grading-period deadlines behind the pace line on /. Earliest period first. */
export function GradingPeriodsCard({ periods }: { periods: GradingPeriod[] }) {
  const [rows, setRows] = useState<Row[]>(periods.map((p) => ({ name: p.name, closesOn: p.closes_on, target: String(p.target_hours) })));
  const [formError, setFormError] = useState<string | null>(null);
  const { pending, run } = useAdminAction();

  const edit = (i: number, patch: Partial<Row>) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    if (formError) setFormError(null);
  };

  function submit() {
    const parsed = rows.map((r) => ({ name: r.name, closes_on: r.closesOn, target_hours: r.target.trim() === "" ? Number.NaN : Number(r.target) }));
    try {
      validateGradingPeriods(parsed);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Those grading periods aren't valid.");
      return;
    }
    setFormError(null);
    void run(() => setGradingPeriodsAction(parsed)).then((result) => {
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Grading periods saved.");
    });
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-3">
      <FormErrorSummary id="grading-periods-error" error={formError} />
      <ul className="flex flex-col gap-2">
        {rows.map((row, i) => (
          <li key={i} className="flex items-end gap-2">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`period-name-${i}`} className="text-xs">Name</Label>
              <Input
                id={`period-name-${i}`}
                maxLength={MAX_PERIOD_NAME}
                value={row.name}
                aria-describedby="grading-periods-error"
                onChange={(e) => edit(i, { name: e.target.value })}
                className="h-8 w-24"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`period-closes-${i}`} className="text-xs">Closes</Label>
              <Input
                id={`period-closes-${i}`}
                type="date"
                value={row.closesOn}
                aria-describedby="grading-periods-error"
                onChange={(e) => edit(i, { closesOn: e.target.value })}
                className="h-8 w-40"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`period-target-${i}`} className="text-xs">Target hours</Label>
              <Input
                id={`period-target-${i}`}
                type="number"
                inputMode="decimal"
                min={0}
                max={MAX_PERIOD_TARGET}
                value={row.target}
                aria-describedby="grading-periods-error"
                onChange={(e) => edit(i, { target: e.target.value })}
                className="h-8 w-24"
              />
            </div>
            <Button size="sm" variant="ghost" type="button" aria-label={`Remove period ${i + 1}`} onClick={() => { setRows((rs) => rs.filter((_, j) => j !== i)); setFormError(null); }}>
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
          disabled={rows.length >= MAX_GRADING_PERIODS}
          onClick={() => setRows((rs) => [...rs, { name: "", closesOn: "", target: "" }])}
        >
          Add period
        </Button>
        <Button size="sm" type="submit" loading={pending} data-motion="submit-pending">
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
