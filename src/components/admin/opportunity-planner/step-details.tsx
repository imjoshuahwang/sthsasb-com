"use client";

// Step 1 of 3. Identity only: what this event is, where it happens by default,
// and the colour its cards wear. Nothing here varies per date — anything that
// does lives in step 2 on the shift template.

import { CheckIcon } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import { CATEGORIES, DEFAULT_SHIFT_LOCATION } from "@/lib/types";
import type { PlannerDraft } from "./planner-model";
import { EVENT_KINDS } from "./event-role-templates";

export function StepDetails({
  draft,
  patch,
}: {
  draft: PlannerDraft;
  patch: (p: Partial<PlannerDraft>) => void;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-1.5">
        <Label htmlFor="plan-name">Event name</Label>
        <Input
          id="plan-name"
          value={draft.name}
          onChange={(e) => patch({ name: e.target.value })}
          placeholder="Homecoming setup"
          autoFocus
        />
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="plan-welcome">Welcome message</Label>
        <Textarea
          id="plan-welcome"
          value={draft.welcomeMessage}
          onChange={(e) => patch({ welcomeMessage: e.target.value })}
          placeholder="What this is and why it matters. Students read this once, at the top of the event."
          rows={3}
        />
        <p className="text-xs text-muted-foreground">
          Shown once at the top of the event — not on every shift.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="plan-event-kind">Event kind</Label>
          <Select value={draft.eventKind || undefined} onValueChange={(v) => patch({
            eventKind: v as PlannerDraft["eventKind"], roles: [],
            defaultLocation: v === "prom" && draft.defaultLocation === DEFAULT_SHIFT_LOCATION
              ? "Off campus" : draft.defaultLocation,
          })}>
            <SelectTrigger id="plan-event-kind" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{EVENT_KINDS.map((kind) => (
              <SelectItem key={kind.value} value={kind.value}>{kind.label}</SelectItem>
            ))}</SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="plan-category">Category</Label>
          <Select value={draft.category} onValueChange={(v) => patch({ category: (v as string) ?? "" })}>
            <SelectTrigger id="plan-category" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>{c}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="plan-location">Default location</Label>
          <Input
            id="plan-location"
            value={draft.defaultLocation}
            onChange={(e) => patch({ defaultLocation: e.target.value })}
            placeholder={DEFAULT_SHIFT_LOCATION}
          />
          <p className="text-xs text-muted-foreground">
            Prefilled into every shift. Defaults to {DEFAULT_SHIFT_LOCATION}.
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Label htmlFor="plan-slip">Needs permission slip</Label>
        <Switch
          id="plan-slip"
          checked={draft.requiresSlip}
          onCheckedChange={(v) => patch({ requiresSlip: v })}
        />
      </div>

      <div className="grid gap-1.5">
        <Label>Colour</Label>
        <div className="flex flex-wrap gap-3">
          {OPPORTUNITY_COLORS.map((c) => {
            const selected = draft.color === c.value;
            return (
              <button
                key={c.value}
                type="button"
                aria-label={c.name}
                title={c.name}
                aria-pressed={selected}
                onClick={() => patch({ color: c.value })}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition-shadow",
                  selected ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-border",
                )}
                style={{ backgroundColor: c.value }}
              >
                {selected && (
                  <CheckIcon className="t-swatch-check size-3.5 text-background" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
