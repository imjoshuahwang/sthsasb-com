"use client";

// Editing one dated shift.
//
// If the shift belongs to a repeat, the scope question comes FIRST and starts
// unanswered — "Save" stays disabled until someone picks one. There is no
// default, and certainly not the "every occurrence" one: "I moved one Tuesday
// and it moved all of them" is the failure people remember.

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { CAPACITY_CONFIRM_HINT } from "@/lib/data/core";
import { updateOpportunityAction, updateSeriesAction } from "@/app/admin/actions";
import { schoolTimeOf } from "@/lib/opportunities/schedule";
import type { OpportunityWithCounts, SeriesEditScope } from "@/lib/types";

const SCOPES: { value: SeriesEditScope; label: string; hint: string }[] = [
  {
    value: "occurrence",
    label: "Only this shift",
    hint: "Every other date is untouched. This one stops following the repeat, so a later “all” edit can't undo it.",
  },
  {
    value: "future",
    label: "This shift and later ones",
    hint: "Dates before this one keep what they have now.",
  },
  {
    value: "series",
    label: "Every shift in the repeat",
    hint: "Including dates that have already happened.",
  },
];

export function EditShiftDialog({
  shift,
  open,
  onOpenChange,
}: {
  shift: OpportunityWithCounts;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const inSeries = Boolean(shift.seriesId);
  const [scope, setScope] = useState<SeriesEditScope | null>(null);
  const [title, setTitle] = useState(shift.title);
  const [location, setLocation] = useState(shift.location);
  const [startTime, setStartTime] = useState(schoolTimeOf(shift.startsAt));
  const [durationMinutes, setDurationMinutes] = useState(
    Math.max(1, Math.round((new Date(shift.endsAt).getTime() - new Date(shift.startsAt).getTime()) / 60000)),
  );
  const [capacity, setCapacity] = useState(shift.capacity);
  const [hoursValue, setHoursValue] = useState(shift.hoursValue);
  const [bonusHours, setBonusHours] = useState(shift.bonusHours);
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      // Series edits never hit the capacity rule (updateSeries doesn't call
      // assertCapacity), so only the one-off save needs a confirm retry.
      const saveOne = (confirmCapacityBelowConfirmed: boolean) =>
        updateOpportunityAction(
          shift.id,
          { title, location, capacity, hoursValue, bonusHours },
          { confirmCapacityBelowConfirmed },
        );
      let result = inSeries
        ? await updateSeriesAction({
            seriesId: shift.seriesId as string,
            opportunityId: shift.id,
            scope: scope as SeriesEditScope,
            template: { title, location, startTime, durationMinutes, capacity, hoursValue, bonusHours },
          })
        : await saveOne(false);
      // Lowering spots under the confirmed count waitlists students: show the
      // server's message and retry only if the admin agrees.
      if (!inSeries && !result.ok && result.error.endsWith(CAPACITY_CONFIRM_HINT) && window.confirm(result.error)) {
        result = await saveOne(true);
      }
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        inSeries
          ? SCOPES.find((s) => s.value === scope)?.label ?? "Saved"
          : "Shift updated",
      );
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col overflow-hidden p-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit {format(new Date(shift.startsAt), "EEE, MMM d")}</DialogTitle>
          <DialogDescription>
            {inSeries
              ? "This shift repeats. Choose what the edit should touch before saving."
              : "A one-off shift — nothing else changes."}
          </DialogDescription>
        </DialogHeader>

        <div className="-mr-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-2">
          {inSeries && (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Apply this edit to
              </legend>
              {SCOPES.map((s) => (
                <label
                  key={s.value}
                  className={cn(
                    "flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors",
                    scope === s.value ? "border-primary bg-muted/50" : "border-border hover:bg-muted/40",
                  )}
                >
                  <input
                    type="radio"
                    name="series-scope"
                    className="mt-0.5 accent-primary"
                    checked={scope === s.value}
                    onChange={() => setScope(s.value)}
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-foreground">{s.label}</span>
                    <span className="block text-xs text-muted-foreground">{s.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="edit-title">Title</Label>
            <Input id="edit-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-location">Location</Label>
            <Input id="edit-location" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          {inSeries && (
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="edit-time">Starts at</Label>
                <Input id="edit-time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="edit-duration">Minutes</Label>
                <Input
                  id="edit-duration"
                  type="number"
                  min={1}
                  step={15}
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                />
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="edit-capacity">Spots</Label>
              <Input
                id="edit-capacity"
                type="number"
                min={1}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-hours">Base credit</Label>
              <Input
                id="edit-hours"
                type="number"
                min={0}
                step={0.5}
                value={hoursValue}
                onChange={(e) => setHoursValue(Number(e.target.value))}
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="edit-bonus">Bonus hours</Label>
            <Input
              id="edit-bonus"
              type="number"
              min={0}
              step={0.5}
              value={bonusHours}
              onChange={(e) => setBonusHours(Number(e.target.value))}
            />
            <p className="text-xs text-muted-foreground">
              Added on top of base credit — attendance awards {hoursValue + bonusHours}h.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={inSeries && scope === null} loading={pending} onClick={submit}>
            {pending ? "Saving…" : inSeries && scope === null ? "Pick a scope first" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
