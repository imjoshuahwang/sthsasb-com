"use client";

import { useState, useTransition } from "react";
import { CheckIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { createOpportunityAction } from "@/app/admin/actions";
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import { CATEGORIES } from "@/lib/types";

type CreateStatus = "draft" | "scheduled" | "open";

const EMPTY_FORM = {
  title: "",
  description: "",
  location: "",
  category: CATEGORIES[0] as string,
  startsDate: "",
  startsTime: "",
  endsDate: "",
  endsTime: "",
  capacity: "8",
  hoursValue: "2",
  color: OPPORTUNITY_COLORS[0],
  status: "open" as CreateStatus,
  publishDate: "",
  publishTime: "",
};

// datetime-local inputs silently report "" until every date AND time segment
// (including AM/PM) is filled in, which let real users submit a form that
// looked complete. Separate date + time inputs are simpler and combine into
// the same "YYYY-MM-DDTHH:mm" shape the server expects.
function combineDateTime(date: string, time: string): string {
  if (!date || !time) return "";
  return `${date}T${time}`;
}

export function NewOpportunityDialog() {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [pending, startTransition] = useTransition();

  function set<K extends keyof typeof EMPTY_FORM>(key: K, value: (typeof EMPTY_FORM)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function submit() {
    startTransition(async () => {
      const capacity = Number(form.capacity);
      const hoursValue = Number(form.hoursValue);
      const startsAt = combineDateTime(form.startsDate, form.startsTime);
      const endsAt = combineDateTime(form.endsDate, form.endsTime);
      const publishAt = combineDateTime(form.publishDate, form.publishTime);

      if (!form.title.trim()) {
        toast.error("Title is required.");
        return;
      }
      if (!form.location.trim()) {
        toast.error("Location is required.");
        return;
      }
      const missingDateTime: string[] = [];
      if (!startsAt) missingDateTime.push("Start date and time");
      if (!endsAt) missingDateTime.push("End date and time");
      if (form.status === "scheduled" && !publishAt) missingDateTime.push("Publish date and time");
      if (missingDateTime.length > 0) {
        toast.error(`${missingDateTime.join(", ")} ${missingDateTime.length > 1 ? "are" : "is"} required.`);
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
      const result = await createOpportunityAction({
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        category: form.category,
        startsAt,
        endsAt,
        capacity,
        hoursValue,
        color: form.color,
        status: form.status,
        publishAt: form.status === "scheduled" ? publishAt || null : null,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Created "${result.data.title}"`);
      setForm(EMPTY_FORM);
      setOpen(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setForm(EMPTY_FORM);
      }}
    >
      <DialogTrigger render={<Button size="sm" />}>
        <PlusIcon />
        New opportunity
      </DialogTrigger>
      <DialogContent className="flex max-h-[85vh] flex-col p-6 sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>New opportunity</DialogTitle>
        </DialogHeader>

        {/* flex-1 + min-h-0 (not a fixed max-h) so this pane takes exactly the
            space left over between the header and footer — a fixed vh clipped
            the last field (Status) right against the footer's opaque
            background, reading as the footer overlapping the form. */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-1">
          <div className="grid gap-1.5">
            <Label htmlFor="op-title">Title</Label>
            <Input
              id="op-title"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
              placeholder="Club Rush Setup"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="op-desc">Description</Label>
            <Textarea
              id="op-desc"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="What the shift actually is"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="op-location">Location</Label>
              <Input
                id="op-location"
                value={form.location}
                onChange={(e) => set("location", e.target.value)}
                placeholder="Quad"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="op-category">Category</Label>
              <Select value={form.category} onValueChange={(v) => set("category", (v as string) ?? "")}>
                <SelectTrigger id="op-category" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>{c}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="op-starts-date">Starts</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id="op-starts-date"
                  type="date"
                  value={form.startsDate}
                  onChange={(e) => set("startsDate", e.target.value)}
                />
                <Input
                  id="op-starts-time"
                  type="time"
                  value={form.startsTime}
                  onChange={(e) => set("startsTime", e.target.value)}
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="op-ends-date">Ends</Label>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  id="op-ends-date"
                  type="date"
                  value={form.endsDate}
                  onChange={(e) => set("endsDate", e.target.value)}
                />
                <Input
                  id="op-ends-time"
                  type="time"
                  value={form.endsTime}
                  onChange={(e) => set("endsTime", e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="op-capacity">Capacity</Label>
              <Input
                id="op-capacity"
                type="number"
                min={1}
                value={form.capacity}
                onChange={(e) => set("capacity", e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="op-hours">Hours value</Label>
              <Input
                id="op-hours"
                type="number"
                min={0}
                step={0.5}
                value={form.hoursValue}
                onChange={(e) => set("hoursValue", e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Color</Label>
            <div className="flex flex-wrap gap-3">
              {OPPORTUNITY_COLORS.map((c) => {
                const selected = form.color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    aria-pressed={selected}
                    onClick={() => set("color", c)}
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full ring-offset-2 ring-offset-background transition-shadow",
                      // A dark ring (ring-foreground) on a dark swatch reads as one
                      // smeared edge instead of two — ring-primary stays legible
                      // against every swatch, dark or light, and the checkmark
                      // below doesn't depend on the ring being visible at all.
                      selected ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-border",
                    )}
                    style={{ backgroundColor: c }}
                  >
                    {selected && (
                      <CheckIcon className="size-3.5 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]" aria-hidden />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="op-status">Status</Label>
              <Select
                value={form.status}
                onValueChange={(v) => set("status", v as CreateStatus)}
              >
                <SelectTrigger id="op-status" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Open now</SelectItem>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {form.status === "scheduled" && (
              <div className="grid gap-1.5">
                <Label htmlFor="op-publish-date">Publish at</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    id="op-publish-date"
                    type="date"
                    value={form.publishDate}
                    onChange={(e) => set("publishDate", e.target.value)}
                  />
                  <Input
                    id="op-publish-time"
                    type="time"
                    value={form.publishTime}
                    onChange={(e) => set("publishTime", e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? "Creating…" : "Create opportunity"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
