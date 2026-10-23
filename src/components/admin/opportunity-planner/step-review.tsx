"use client";

// Step 3 of 3. The chronological timeline of every shift this plan will
// create, computed by the shared expander before a single row is written.

import { format } from "date-fns";
import { AlertCircleIcon, CalendarDaysIcon, ClockIcon, MapPinIcon, UsersIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { schoolTimeOf } from "@/lib/opportunities/schedule";
import {
  civilToLocalNoon, durationLabel, shiftCountLabel, type PlannerDraft, type SchedulePreview,
} from "./planner-model";

export function StepReview({
  draft,
  preview,
}: {
  draft: PlannerDraft;
  preview: SchedulePreview;
}) {
  if (preview.error) {
    return (
      <p className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
        <AlertCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>{preview.error}</span>
      </p>
    );
  }

  const credit = draft.hoursValue + draft.bonusHours;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
        <div className="flex items-center gap-2">
          <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: draft.color }} aria-hidden />
          <p className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
            {draft.name.trim() || "Untitled event"}
          </p>
        </div>
        {draft.welcomeMessage.trim() ? (
          <p className="text-sm text-muted-foreground">{draft.welcomeMessage.trim()}</p>
        ) : null}
        {draft.roles.length === 0 && <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs text-muted-foreground sm:grid-cols-4">
          <Fact icon={<MapPinIcon className="size-3.5" aria-hidden />} label="Where" value={draft.defaultLocation} />
          <Fact icon={<ClockIcon className="size-3.5" aria-hidden />} label="Length" value={durationLabel(draft.durationMinutes)} />
          <Fact icon={<UsersIcon className="size-3.5" aria-hidden />} label="Spots" value={`${draft.capacity} per shift`} />
          <Fact
            icon={<CalendarDaysIcon className="size-3.5" aria-hidden />}
            label="Credit"
            value={draft.bonusHours > 0 ? `${credit}h (${draft.hoursValue} + ${draft.bonusHours} bonus)` : `${credit}h`}
          />
        </dl>}
      </div>

      <p aria-live="polite" className="text-sm font-medium text-foreground">
        {shiftCountLabel(preview.occurrences.length)}.
      </p>

      <ol className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto rounded-lg border border-border">
        {preview.occurrences.map((occ, index) => (
          <li key={`${occ.date}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
            <span className="text-foreground">{format(civilToLocalNoon(occ.date), "EEE, MMM d, yyyy")}{occ.template ? ` · ${occ.template.title} · ${occ.template.capacity} spots` : ""}</span>
            <span className={cn("shrink-0 font-mono text-xs tabular-nums text-muted-foreground")}>
              {formatSchoolTime(occ.startsAt)}–{formatSchoolTime(occ.endsAt)}
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        Publishing opens every one of these for signups. Saving as a draft keeps them off the student board until you open them.
      </p>
    </div>
  );
}

function formatSchoolTime(instant: string): string {
  const [hours, minutes] = schoolTimeOf(instant).split(":").map(Number);
  const suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="flex items-center gap-1">{icon}{label}</dt>
      <dd className="truncate text-foreground">{value}</dd>
    </div>
  );
}
