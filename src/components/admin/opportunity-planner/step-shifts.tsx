"use client";

// Step 2 of 3. The repeat rule and the shift template it stamps onto every
// generated date.
//
// The date grid is the app's existing React DayPicker wrapper
// (components/ui/calendar) rather than a second calendar idiom — DayPicker
// already gives arrow-key navigation, a labelled grid, and per-day buttons a
// screen reader can read, which a hand-rolled grid of divs would not.

import { useMemo } from "react";
import { format, startOfToday } from "date-fns";
import { AlertCircleIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { MAX_SCHEDULE_SPAN_DAYS } from "@/lib/types";
import type { DayType } from "@/lib/data/core/school-calendar";
import { PRESET_LABELS, dayTypeOf, presetFor, startTimeWarning, type PresetKind } from "@/lib/bell-schedule";
import {
  ORDINAL_OPTIONS,
  SCHEDULE_KIND_LABELS,
  WEEKDAY_LABELS,
  civilToLocalNoon,
  durationLabel,
  addStandardRoles,
  localDateToCivil,
  shiftCountLabel,
  type MonthlyMode,
  type PlannerDraft,
  type ScheduleKind,
  type SchedulePreview,
} from "./planner-model";
import { numericErrors } from "./planner-guards";

function NumberField({
  id, label, value, onChange, min, step, hint, error,
}: {
  id: string; label: string; value: number; onChange: (n: number) => void;
  min?: number; step?: number; hint?: string; error?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={min}
        step={step}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={Number.isFinite(value) ? value : ""}
        onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
      />
      {error ? (
        <p id={`${id}-error`} className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function StepShifts({
  draft,
  patch,
  preview,
  dayTypes,
}: {
  draft: PlannerDraft;
  patch: (p: Partial<PlannerDraft>) => void;
  preview: SchedulePreview;
  dayTypes?: Record<string, DayType>;
}) {
  const errors = numericErrors(draft);
  const selectedDates = useMemo(
    () => draft.dates.map(civilToLocalNoon),
    [draft.dates],
  );

  const repeats = draft.kind !== "dates";
  // Advice only, never a block: the first date that doesn't fit its bell schedule.
  const timeWarnings = preview.occurrences.flatMap((occurrence) => {
    const w = startTimeWarning(occurrence.date, occurrence.template?.startTime ?? draft.startTime, dayTypes);
    return w ? [`${format(civilToLocalNoon(occurrence.date), "MMM d")} ${occurrence.template?.title ?? "Shift"}: ${w}`] : [];
  });
  const presetDayType = preview.dates[0] ? dayTypeOf(preview.dates[0], dayTypes) : null;
  const firstSelectableDate = format(startOfToday(), "yyyy-MM-dd");

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor="plan-kind">How often</Label>
        <Select
          value={draft.kind}
          onValueChange={(v) => patch({ kind: v as ScheduleKind })}
        >
          <SelectTrigger id="plan-kind" className="w-full">
            {/* Base UI's Select.Value renders the raw stored value unless it is
                given a formatter, so without this the closed control reads
                "weekly" instead of "Every week". Every Select in this planner
                whose value differs from its label needs one. */}
            <SelectValue>
              {(v) => SCHEDULE_KIND_LABELS.find((k) => k.value === v)?.label ?? String(v ?? "")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {SCHEDULE_KIND_LABELS.map((k) => (
              <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          {SCHEDULE_KIND_LABELS.find((k) => k.value === draft.kind)?.blurb}
        </p>
      </div>

      {draft.kind === "dates" ? (
        <div
          role="group"
          aria-labelledby="plan-dates-label"
          aria-describedby="plan-dates-count plan-dates-timezone"
          className="flex flex-col gap-2"
        >
          <Label id="plan-dates-label">Dates</Label>
          <div className="overflow-x-auto rounded-lg border border-border">
            <Calendar
              mode="multiple"
              selected={selectedDates}
              onSelect={(next) =>
                patch({ dates: (next ?? []).map(localDateToCivil).sort() })
              }
              disabled={{ before: startOfToday() }}
              defaultMonth={selectedDates[0]}
              className="mx-auto"
            />
          </div>
          <p id="plan-dates-count" aria-live="polite" className="text-xs text-muted-foreground">
            {draft.dates.length === 0
              ? "No dates picked yet. Use the arrow keys to move, space or enter to pick a day."
              : `${draft.dates.length} date${draft.dates.length === 1 ? "" : "s"} picked: ${draft.dates
                  .map((d) => format(civilToLocalNoon(d), "MMM d"))
                  .join(", ")}`}
          </p>
          <p id="plan-dates-timezone" className="text-xs text-muted-foreground">
            Dates follow Santa Teresa&apos;s local school day; past dates are unavailable.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="plan-starts-on">First date</Label>
              <Input
                id="plan-starts-on"
                type="date"
                min={firstSelectableDate}
                value={draft.startsOn}
                onChange={(e) => patch({ startsOn: e.target.value })}
                aria-describedby="plan-date-timezone"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="plan-ends-on">Last date</Label>
              <Input
                id="plan-ends-on"
                type="date"
                min={firstSelectableDate}
                value={draft.endsOn}
                onChange={(e) => patch({ endsOn: e.target.value })}
                aria-describedby="plan-date-timezone plan-ends-on-help"
              />
              <p id="plan-ends-on-help" className="text-xs text-muted-foreground">
                Required — a repeat can run up to one school year ({MAX_SCHEDULE_SPAN_DAYS} days).
              </p>
            </div>
          </div>
          <p id="plan-date-timezone" className="text-xs text-muted-foreground">
            Dates follow Santa Teresa&apos;s local school day; past dates are unavailable.
          </p>

          <NumberField
            id="plan-interval"
            label={
              draft.kind === "daily" ? "Every N days"
                : draft.kind === "weekly" ? "Every N weeks" : "Every N months"
            }
            value={draft.interval}
            min={1}
            onChange={(n) => patch({ interval: n })}
          />

          {draft.kind === "weekly" && (
            <div role="group" aria-labelledby="plan-weekdays-label" className="grid gap-1.5">
              <Label id="plan-weekdays-label">On these days</Label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((label, i) => {
                  const on = draft.weekdays.includes(i);
                  return (
                    <button
                      key={label}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        patch({
                          weekdays: on
                            ? draft.weekdays.filter((d) => d !== i)
                            : [...draft.weekdays, i],
                        })
                      }
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-medium ring-1 transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                        on
                          ? "bg-foreground text-background ring-foreground"
                          : "text-muted-foreground ring-border hover:bg-muted",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {draft.kind === "monthly" && (
            <div className="flex flex-col gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="plan-monthly-mode">Which day</Label>
                <Select
                  value={draft.monthlyMode}
                  onValueChange={(v) => patch({ monthlyMode: v as MonthlyMode })}
                >
                  <SelectTrigger id="plan-monthly-mode" className="w-full">
                    <SelectValue>
                      {(v) => (v === "weekday_of_month"
                        ? "A weekday, e.g. the second Tuesday"
                        : "A date, e.g. the 14th")}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="day_of_month">A date, e.g. the 14th</SelectItem>
                    <SelectItem value="weekday_of_month">A weekday, e.g. the second Tuesday</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {draft.monthlyMode === "day_of_month" ? (
                <NumberField
                  id="plan-day-of-month"
                  label="Day of the month"
                  value={draft.dayOfMonth}
                  min={1}
                  onChange={(n) => patch({ dayOfMonth: n })}
                  hint="Months without that day are skipped, never rolled forward."
                />
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label htmlFor="plan-ordinal">Which one</Label>
                    <Select
                      value={String(draft.ordinal)}
                      onValueChange={(v) => patch({ ordinal: Number(v) as PlannerDraft["ordinal"] })}
                    >
                      <SelectTrigger id="plan-ordinal" className="w-full">
                        <SelectValue>
                          {(v) => ORDINAL_OPTIONS.find((o) => String(o.value) === String(v))?.label ?? String(v ?? "")}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {ORDINAL_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={String(o.value)}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="plan-weekday">Weekday</Label>
                    <Select
                      value={String(draft.weekday)}
                      onValueChange={(v) => patch({ weekday: Number(v) })}
                    >
                      <SelectTrigger id="plan-weekday" className="w-full">
                        <SelectValue>
                          {(v) => WEEKDAY_LABELS[Number(v)] ?? String(v ?? "")}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {WEEKDAY_LABELS.map((label, i) => (
                          <SelectItem key={label} value={String(i)}>{label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {draft.eventKind && (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <Button type="button" variant="outline" disabled={draft.roles.length > 0} onClick={() => patch({ roles: addStandardRoles(draft).roles })}>
            Add standard roles
          </Button>
          {draft.roles.map((role, index) => {
            const update = (change: Partial<typeof role>) => patch({ roles: draft.roles.map((item, i) => i === index ? { ...item, ...change } : item) });
            return (
              <div key={index} className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-2">
                <div className="grid gap-1"><Label htmlFor={`role-title-${index}`}>Role</Label><Input id={`role-title-${index}`} value={role.title} onChange={(e) => update({ title: e.target.value })} /></div>
                <div className="grid gap-1"><Label htmlFor={`role-location-${index}`}>Location</Label><Input id={`role-location-${index}`} value={role.location} onChange={(e) => update({ location: e.target.value })} /></div>
                <div className="grid gap-1"><Label htmlFor={`role-time-${index}`}>Starts at</Label><Input id={`role-time-${index}`} type="time" value={role.startTime} onChange={(e) => update({ startTime: e.target.value })} /></div>
                <NumberField id={`role-duration-${index}`} label="Length (minutes)" value={role.durationMinutes} min={1} onChange={(n) => update({ durationMinutes: n })} />
                <NumberField id={`role-capacity-${index}`} label="Spots" value={role.capacity} min={1} onChange={(n) => update({ capacity: n })} />
                <NumberField id={`role-hours-${index}`} label="Base credit (hours)" value={role.hoursValue} min={0} step={0.5} onChange={(n) => update({ hoursValue: n })} />
                <NumberField id={`role-bonus-${index}`} label="Bonus hours" value={role.bonusHours} min={0} step={0.5} onChange={(n) => update({ bonusHours: n })} />
                <div className="grid gap-1 sm:col-span-2"><Label htmlFor={`role-description-${index}`}>Description</Label><Textarea id={`role-description-${index}`} value={role.description} onChange={(e) => update({ description: e.target.value })} /></div>
                <div className="grid gap-1 sm:col-span-2"><Label htmlFor={`role-details-${index}`}>Shift details</Label><Textarea id={`role-details-${index}`} maxLength={500} value={role.details ?? ""} onChange={(e) => update({ details: e.target.value })} /></div>
                <Button type="button" variant="ghost" onClick={() => patch({ roles: draft.roles.filter((_, i) => i !== index) })}>Remove role</Button>
              </div>
            );
          })}
        </div>
      )}
      {draft.roles.length === 0 && <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Every shift
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="plan-start-time">Starts at</Label>
            <Input
              id="plan-start-time"
              type="time"
              value={draft.startTime}
              onChange={(e) => patch({ startTime: e.target.value })}
            />
            <div className="flex gap-1.5" role="group" aria-label="Time presets">
              {(Object.keys(PRESET_LABELS) as PresetKind[]).map((kind) => {
                const preset = presetFor(kind, presetDayType);
                return (
                  <button
                    key={kind}
                    type="button"
                    disabled={!preset}
                    onClick={() => preset && patch(preset)}
                    className="rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                  >
                    {PRESET_LABELS[kind]}
                  </button>
                );
              })}
            </div>
            {timeWarnings.length > 0 && (
              <p role="status" className="flex items-start gap-1.5 text-xs text-amber-700">
                <AlertCircleIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  {timeWarnings[0]}
                  {timeWarnings.length > 1 ? ` (+${timeWarnings.length - 1} more)` : ""}
                </span>
              </p>
            )}
          </div>
          <NumberField
            id="plan-duration"
            error={errors.durationMinutes}
            label="Length (minutes)"
            value={draft.durationMinutes}
            min={1}
            step={15}
            onChange={(n) => patch({ durationMinutes: n })}
            hint={Number.isFinite(draft.durationMinutes) ? durationLabel(draft.durationMinutes) : undefined}
          />
          <NumberField
            id="plan-capacity"
            error={errors.capacity}
            label="Spots per shift"
            value={draft.capacity}
            min={1}
            onChange={(n) => patch({ capacity: n })}
          />
          <NumberField
            id="plan-hours"
            error={errors.hoursValue}
            label="Base credit (hours)"
            value={draft.hoursValue}
            min={0}
            step={0.5}
            onChange={(n) => patch({ hoursValue: n })}
          />
          <NumberField
            id="plan-bonus"
            error={errors.bonusHours}
            label="Bonus hours"
            value={draft.bonusHours}
            min={0}
            step={0.5}
            onChange={(n) => patch({ bonusHours: n })}
            hint="Added on top of base credit, not instead of it."
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="plan-desc">Shift description</Label>
          <Textarea
            id="plan-desc"
            value={draft.description}
            onChange={(e) => patch({ description: e.target.value })}
            placeholder="What the shift actually is, and how to coordinate."
            rows={2}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="plan-details">Shift details</Label>
          <Textarea id="plan-details" maxLength={500} value={draft.details} onChange={(e) => patch({ details: e.target.value })} rows={2} />
        </div>
      </div>}

      <p
        aria-live="polite"
        className={cn(
          "flex items-start gap-1.5 text-sm",
          preview.error ? "text-destructive" : "text-muted-foreground",
        )}
      >
        {preview.error ? <AlertCircleIcon className="mt-0.5 size-4 shrink-0" aria-hidden /> : null}
        <span>
          {preview.error ?? `${shiftCountLabel(preview.dates.length)}${repeats ? "." : "."}`}
        </span>
      </p>
    </div>
  );
}
