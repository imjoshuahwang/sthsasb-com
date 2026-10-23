"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { setAtRiskLeadDaysAction } from "@/app/admin/settings/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

/** Staff edit of how many days before a period closes the at-risk list appears. */
export function AtRiskLeadDaysCard({ days }: { days: number }) {
  const [value, setValue] = useState(String(days));
  const [formError, setFormError] = useState<string | null>(null);
  const { pending, run } = useAdminAction();

  function submit() {
    const n = Number(value);
    if (!value.trim() || !Number.isInteger(n) || n < 1 || n > 60) {
      setFormError("Enter a whole number of days from 1 to 60.");
      return;
    }
    setFormError(null);
    void run(() => setAtRiskLeadDaysAction(n)).then((result) => {
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("At-risk window saved.");
    });
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-3">
      <FormErrorSummary id="at-risk-lead-days-error" error={formError} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="at-risk-lead-days" className="text-xs">Days before close</Label>
          <Input
            id="at-risk-lead-days"
            type="number"
            inputMode="numeric"
            min={1}
            max={60}
            value={value}
            aria-describedby="at-risk-lead-days-error"
            onChange={(e) => { setValue(e.target.value); if (formError) setFormError(null); }}
            className="h-8 w-28"
          />
        </div>
        <Button size="sm" type="submit" loading={pending} data-motion="submit-pending">
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
