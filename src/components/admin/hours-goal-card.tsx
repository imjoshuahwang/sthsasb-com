"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormErrorSummary } from "@/components/ui/form-feedback";
import { setHoursGoalAction } from "@/app/admin/settings/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";

/** Staff edit of the semester hours goal shown to students on / and /me. */
export function HoursGoalCard({ goal }: { goal: number }) {
  const [value, setValue] = useState(String(goal));
  const [formError, setFormError] = useState<string | null>(null);
  const { pending, run } = useAdminAction();

  function submit() {
    const n = Number(value);
    if (!value.trim() || !Number.isInteger(n) || n < 1 || n > 500) {
      setFormError("Enter a whole number of hours from 1 to 500.");
      return;
    }
    setFormError(null);
    void run(() => setHoursGoalAction(n)).then((result) => {
      if (!result.ok) {
        setFormError(result.error);
        toast.error(result.error);
        return;
      }
      toast.success("Hours goal saved.");
    });
  }

  return (
    <form noValidate onSubmit={(event) => { event.preventDefault(); submit(); }} className="flex flex-col gap-3">
      <FormErrorSummary id="hours-goal-error" error={formError} />
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="hours-goal" className="text-xs">Hours goal</Label>
          <Input
            id="hours-goal"
            type="number"
            inputMode="numeric"
            min={1}
            max={500}
            value={value}
            aria-describedby="hours-goal-error"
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
