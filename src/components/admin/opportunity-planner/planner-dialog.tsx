"use client";

// The three-step organizer flow: Details -> Shifts & dates -> Review & publish.
//
// This is the heavy component (DayPicker plus the whole form), so nothing
// imports it directly — planner-launcher.tsx pulls it in through next/dynamic
// only once someone clicks "New event", the same trick sidebar.tsx uses for
// motion/react.

import { useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import type { DayType } from "@/lib/data/core/school-calendar";
import { cn } from "@/lib/utils";
import { createEventPlanAction } from "@/app/admin/actions";
import { StepDetails } from "./step-details";
import { StepShifts } from "./step-shifts";
import { StepReview } from "./step-review";
import {
  buildSchedule, buildTemplate, detailsComplete, emptyDraft, previewSchedule,
  type PlannerDraft,
} from "./planner-model";
import { isDraftDirty, nextHint, numericErrors } from "./planner-guards";
import { createPlannerDraftRecoveryPersistence, type PlannerDraftRecovery } from "./planner-draft-storage";

const STEPS = [
  { title: "Details", blurb: "What this event is." },
  { title: "Shifts & dates", blurb: "When it happens, and what each shift is worth." },
  { title: "Review & publish", blurb: "Every shift this will create." },
];

export function PlannerDialog({
  open,
  onOpenChange,
  recovery,
  dayTypes,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recovery: PlannerDraftRecovery | null;
  /** Calendar days that break the weekday pattern (minimum, no school). */
  dayTypes?: Record<string, DayType>;
}) {
  const [step, setStep] = useState(() => recovery?.step ?? 0);
  const [draft, setDraft] = useState<PlannerDraft>(() => recovery?.draft ?? emptyDraft());
  const [pending, startTransition] = useTransition();
  const [recoveryPersistence] = useState(createPlannerDraftRecoveryPersistence);

  // The launcher reads storage only in its click handler. This effect only
  // writes the versioned payload, so the dialog is safe to import in SSR code.
  useEffect(() => {
    recoveryPersistence.persist(window.localStorage, { draft, step });
  }, [draft, recoveryPersistence, step]);

  const patch = (p: Partial<PlannerDraft>) => setDraft((d) => ({ ...d, ...p }));
  // The preview and the save call the same expander on the same draft, so the
  // count below and the rows the backend writes cannot disagree.
  const preview = useMemo(() => previewSchedule(draft), [draft]);

  const numericOk = Object.keys(numericErrors(draft)).length === 0;
  const canAdvance = step === 0 ? detailsComplete(draft) : preview.error === null && numericOk;
  const hint = canAdvance ? null : nextHint(step, detailsComplete(draft), preview.error ?? (numericOk ? null : "Fix the highlighted numbers to continue."));
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  function close() {
    // Closing is recovery, not discard: the launcher unmounts this dialog.
    onOpenChange(false);
  }

  function discardSavedDraft() {
    setConfirmingDiscard(false);
    // Do not immediately recreate an empty recovery record after clearing.
    recoveryPersistence.clear(window.localStorage);
    setStep(0);
    setDraft(emptyDraft());
    toast.success("Saved browser draft discarded.");
  }

  function save(status: "draft" | "open") {
    startTransition(async () => {
      const result = await createEventPlanAction({
        event: {
          name: draft.name,
          welcomeMessage: draft.welcomeMessage,
          category: draft.category,
          defaultLocation: draft.defaultLocation,
          color: draft.color,
          requiresSlip: draft.requiresSlip,
        },
        series: { template: buildTemplate(draft), schedule: buildSchedule(draft) },
        status,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const saved = result.data.shiftCount;
      // Say the number back. If it ever differs from what step 3 promised,
      // that is a bug worth shouting about rather than swallowing.
      // The server may resolve before the pending Review-step effect flushes.
      // Clear consumes that stale write while preserving the failed-save path.
      recoveryPersistence.clear(window.localStorage);
      toast.success(
        saved === preview.occurrences.length
          ? `${status === "open" ? "Published" : "Saved"} "${result.data.name}" — ${saved} ${saved === 1 ? "shift" : "shifts"}`
          : `Saved "${result.data.name}", but it created ${saved} shifts and the preview said ${preview.occurrences.length}. Check the dates.`,
      );
      close();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent className="flex max-h-[88vh] w-full flex-col overflow-hidden p-4 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New event</DialogTitle>
          <DialogDescription>
            Step {step + 1} of {STEPS.length} · {STEPS[step].blurb}
          </DialogDescription>
          <p className="text-xs text-muted-foreground">
            Draft saved on this browser until you publish, save as a server draft, or discard it.
          </p>
        </DialogHeader>

        <ol className="flex items-center gap-4 border-b border-border" aria-label="Planner steps">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <button
                type="button"
                // Backwards only: a later step can't be trusted until the one
                // before it is valid.
                disabled={i > step}
                onClick={() => setStep(i)}
                aria-current={i === step ? "step" : undefined}
                className={cn(
                  "-mb-px border-b-2 py-2 text-xs font-medium transition-colors disabled:opacity-50",
                  i === step
                    ? "border-foreground text-foreground"
                    : "border-transparent text-muted-foreground enabled:hover:text-foreground",
                )}
              >
                {i + 1}. {s.title}
              </button>
            </li>
          ))}
        </ol>

        <div className="-mr-2 flex min-h-0 flex-1 flex-col overflow-x-visible overflow-y-auto pr-2">
          {step === 0 && <StepDetails draft={draft} patch={patch} />}
          {step === 1 && <StepShifts draft={draft} patch={patch} preview={preview} dayTypes={dayTypes} />}
          {step === 2 && <StepReview draft={draft} preview={preview} />}
        </div>

        {hint ? (
          <p role="status" className="text-xs text-muted-foreground">{hint}</p>
        ) : null}

        <DialogFooter className="sm:justify-between">
          <div className="flex gap-2">
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => (step === 0 ? close() : setStep(step - 1))}
            >
              {step === 0 ? "Close" : "Back"}
            </Button>
            {confirmingDiscard ? (
              <>
                <Button variant="destructive" disabled={pending} onClick={discardSavedDraft}>
                  Discard draft
                </Button>
                <Button variant="ghost" onClick={() => setConfirmingDiscard(false)}>
                  Keep
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                disabled={pending}
                onClick={() => (isDraftDirty(draft) ? setConfirmingDiscard(true) : discardSavedDraft())}
              >
                Discard saved draft
              </Button>
            )}
          </div>
          {step < STEPS.length - 1 ? (
            <Button disabled={!canAdvance || pending} onClick={() => setStep(step + 1)}>
              Next
            </Button>
          ) : (
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button
                variant="outline"
                disabled={preview.error !== null}
                loading={pending}
                onClick={() => save("draft")}
              >
                Save as draft
              </Button>
              <Button disabled={preview.error !== null} loading={pending} onClick={() => save("open")}>
                {pending ? "Working…" : `Publish ${preview.occurrences.length} shifts`}
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
