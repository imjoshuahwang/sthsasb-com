"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ColorSwatches } from "@/components/admin/color-picker";
import { DEFAULT_OPPORTUNITY_COLOR } from "@/components/admin/opportunity-colors";
import { STATUS_CHOICE_LABEL } from "@/components/cards/opportunity-format";
import { MAX_OCCURRENCES, expandOccurrences } from "@/lib/recurrence";
import { createOpportunityAction } from "@/app/admin/actions";
import { cn } from "@/lib/utils";

type CreateStatus = "draft" | "scheduled" | "open";

const WEEKDAYS = [
  { value: 0, label: "S" }, { value: 1, label: "M" }, { value: 2, label: "T" },
  { value: 3, label: "W" }, { value: 4, label: "T" }, { value: 5, label: "F" }, { value: 6, label: "S" },
];
const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const EMPTY_FORM = {
  title: "", description: "", location: "", startsAt: "", endsAt: "",
  capacity: "8", hoursValue: "2", color: DEFAULT_OPPORTUNITY_COLOR,
  status: "open" as CreateStatus, publishAt: "",
  repeatWeekdays: [] as number[], repeatUntil: "",
};

/**
 * Create an opportunity — optionally a whole series of them.
 *
 * Two things here that weren't in v1 and should have been: "Save as draft" is
 * a first-class choice rather than a status you set afterwards, and a shift
 * can repeat weekly. Mr. Pham's after-school help runs three afternoons a week
 * all semester; filing that one form at a time is ~45 identical forms, which
 * is the kind of task that quietly doesn't happen.
 *
 * Opens automatically on `?new=1` so the ⌘K shortcut lands straight in it.
 */
export function NewOpportunityDialog() {
  const router = useRouter();
  const params = useSearchParams();
  // Deep links from the command palette: ?new=1 opens the dialog, and
  // ?repeat=1 pre-arms the repeat section so the shortcut lands on the thing
  // it promised. Both are initial state — an effect would open the dialog one
  // render late and fight anyone who closed it.
  const [open, setOpen] = useState(() => params.get("new") === "1");
  const [form, setForm] = useState(() =>
    params.get("repeat") === "1" ? { ...EMPTY_FORM, repeatWeekdays: [2] } : EMPTY_FORM,
  );
  const [pending, startTransition] = useTransition();

  function set<K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function close(next: boolean) {
    setOpen(next);
    if (!next) {
      setForm(EMPTY_FORM);
      if (params.get("new")) router.replace("/admin/opportunities");
    }
  }

  // Live preview of what "repeat" will actually produce, so nobody discovers
  // they made 60 events after the fact.
  const preview = useMemo(() => {
    if (!form.startsAt || !form.endsAt || form.repeatWeekdays.length === 0 || !form.repeatUntil) return null;
    try {
      const occurrences = expandOccurrences(
        new Date(form.startsAt).toISOString(),
        new Date(form.endsAt).toISOString(),
        form.repeatWeekdays,
        form.repeatUntil,
      );
      return occurrences.length;
    } catch {
      return null;
    }
  }, [form.startsAt, form.endsAt, form.repeatWeekdays, form.repeatUntil]);

  function submit() {
    startTransition(async () => {
      const capacity = Number(form.capacity);
      const hoursValue = Number(form.hoursValue);
      if (!form.title.trim() || !form.location.trim() || !form.startsAt || !form.endsAt) {
        toast.error("Fill in title, location, start, and end.");
        return;
      }
      if (!Number.isFinite(capacity) || capacity < 1) {
        toast.error("Capacity must be a positive number.");
        return;
      }
      if (!Number.isFinite(hoursValue) || hoursValue < 0) {
        toast.error("Hours value can't be negative.");
        return;
      }
      if (form.repeatWeekdays.length > 0 && !form.repeatUntil) {
        toast.error("Pick a date for the repeat to stop.");
        return;
      }
      const result = await createOpportunityAction({
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        startsAt: form.startsAt,
        endsAt: form.endsAt,
        capacity,
        hoursValue,
        color: form.color,
        status: form.status,
        publishAt: form.status === "scheduled" ? form.publishAt || null : null,
        repeatWeekdays: form.repeatWeekdays,
        repeatUntil: form.repeatUntil || null,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const count = result.count ?? 1;
      toast.success(
        count > 1
          ? `Created ${count} dates of “${result.data.title}”.`
          : form.status === "draft"
            ? `Saved “${result.data.title}” to drafts.`
            : `Created “${result.data.title}”.`,
      );
      close(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <Button size="sm" onClick={() => setOpen(true)}>
        <PlusIcon />
        New opportunity
      </Button>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New opportunity</DialogTitle>
          <DialogDescription>
            Students see it as soon as it&apos;s open. Not sure of the date yet? Save it as a draft —
            drafts are invisible to students and live on their own tab.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto pr-1">
          <div className="grid gap-1.5">
            <Label htmlFor="op-title">Title</Label>
            <Input id="op-title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Club Rush Setup" />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="op-desc">Description</Label>
            <Textarea
              id="op-desc"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="What they'll actually be doing, and who to check in with."
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="op-location">Location</Label>
            <Input id="op-location" value={form.location} onChange={(e) => set("location", e.target.value)} placeholder="Quad" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="op-starts">Starts</Label>
              <Input id="op-starts" type="datetime-local" value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="op-ends">Ends</Label>
              <Input id="op-ends" type="datetime-local" value={form.endsAt} onChange={(e) => set("endsAt", e.target.value)} />
            </div>
          </div>

          {/* Repeat weekly */}
          <div className="grid gap-2 rounded-lg bg-muted/40 p-3">
            <Label className="text-xs">Repeat weekly</Label>
            <div className="flex items-center gap-1">
              {WEEKDAYS.map((d, i) => {
                const on = form.repeatWeekdays.includes(d.value);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={WEEKDAY_NAMES[d.value]}
                    aria-pressed={on}
                    onClick={() =>
                      set(
                        "repeatWeekdays",
                        on ? form.repeatWeekdays.filter((x) => x !== d.value) : [...form.repeatWeekdays, d.value],
                      )
                    }
                    className={cn(
                      "size-7 rounded-full text-xs font-medium transition-colors",
                      on ? "bg-foreground text-background" : "text-muted-foreground ring-1 ring-border hover:bg-background",
                    )}
                  >
                    {d.label}
                  </button>
                );
              })}
              <Input
                type="date"
                aria-label="Repeat until"
                value={form.repeatUntil}
                onChange={(e) => set("repeatUntil", e.target.value)}
                className="ml-1 h-7 w-36"
                disabled={form.repeatWeekdays.length === 0}
              />
            </div>
            <p className="text-xs text-muted-foreground">
              {form.repeatWeekdays.length === 0
                ? "Off — this creates one date."
                : preview === null
                  ? "Pick a start, an end time, and a date to stop repeating."
                  : preview > MAX_OCCURRENCES
                    ? `That's ${preview} dates — over the ${MAX_OCCURRENCES} cap. Shorten the end date.`
                    : `Creates ${preview} dates, every ${form.repeatWeekdays.sort().map((d) => WEEKDAY_NAMES[d]).join(" and ")}.`}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="op-capacity">Capacity</Label>
              <Input id="op-capacity" type="number" min={1} value={form.capacity} onChange={(e) => set("capacity", e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="op-hours">Hours value</Label>
              <Input id="op-hours" type="number" min={0} step={1} value={form.hoursValue} onChange={(e) => set("hoursValue", e.target.value)} />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Card colour</Label>
            <ColorSwatches value={form.color} onChange={(c) => set("color", c)} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="op-status">Visibility</Label>
              <Select value={form.status} onValueChange={(v) => set("status", v as CreateStatus)}>
                <SelectTrigger id="op-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">{STATUS_CHOICE_LABEL.open}</SelectItem>
                  <SelectItem value="draft">{STATUS_CHOICE_LABEL.draft}</SelectItem>
                  <SelectItem value="scheduled">{STATUS_CHOICE_LABEL.scheduled}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.status === "scheduled" && (
              <div className="grid gap-1.5">
                <Label htmlFor="op-publish">Publish at</Label>
                <Input id="op-publish" type="datetime-local" value={form.publishAt} onChange={(e) => set("publishAt", e.target.value)} />
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)} disabled={pending}>Cancel</Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? "Creating…" : preview && preview > 1 ? `Create ${preview} dates` : "Create opportunity"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
