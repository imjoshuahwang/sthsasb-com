"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { PencilIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import { updateOpportunityAction } from "@/app/admin/actions";
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import type { OpportunityStatus, OpportunityWithCounts } from "@/lib/types";

// Every editable status except "scheduled" — nothing ever published a
// scheduled opportunity, so it's not offered here either. If this row is
// currently "scheduled" (an old row), it's grandfathered into the list below
// so the select still shows a correct, sane current value.
const EDITABLE_STATUSES: { value: Exclude<OpportunityStatus, "scheduled">; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
  { value: "archived", label: "Archived" },
];

// <input type="datetime-local"> wants "yyyy-MM-ddTHH:mm" in local time.
function toDatetimeLocal(iso: string): string {
  return format(new Date(iso), "yyyy-MM-dd'T'HH:mm");
}

function buildForm(o: OpportunityWithCounts) {
  return {
    title: o.title,
    description: o.description,
    location: o.location,
    startsAt: toDatetimeLocal(o.startsAt),
    endsAt: toDatetimeLocal(o.endsAt),
    capacity: String(o.capacity),
    hoursValue: String(o.hoursValue),
    color: o.color,
    status: o.status,
    imageUrl: o.imageUrl ?? "",
  };
}

export function EditOpportunityDialog({ opportunity }: { opportunity: OpportunityWithCounts }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(() => buildForm(opportunity));
  const [pending, startTransition] = useTransition();

  function set<K extends keyof ReturnType<typeof buildForm>>(
    key: K,
    value: ReturnType<typeof buildForm>[K],
  ) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function submit() {
    startTransition(async () => {
      const capacity = Number(form.capacity);
      const hoursValue = Number(form.hoursValue);
      if (!form.title.trim() || !form.location.trim() || !form.startsAt || !form.endsAt) {
        toast.error("Fill in title, location, start, and end.");
        return;
      }
      if (!Number.isFinite(capacity) || capacity < 1) {
        toast.error("Capacity must be at least 1.");
        return;
      }
      if (!Number.isFinite(hoursValue) || hoursValue < 0) {
        toast.error("Hours value can't be negative.");
        return;
      }
      if (new Date(form.endsAt) <= new Date(form.startsAt)) {
        toast.error("End time must be after the start time.");
        return;
      }
      const trimmedImageUrl = form.imageUrl.trim();
      const result = await updateOpportunityAction(opportunity.id, {
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        startsAt: form.startsAt,
        endsAt: form.endsAt,
        capacity,
        hoursValue,
        color: form.color,
        status: form.status,
        imageUrl: trimmedImageUrl ? trimmedImageUrl : null,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Saved "${result.data.title}"`);
      setOpen(false);
    });
  }

  const statusOptions =
    opportunity.status === "scheduled"
      ? [{ value: "scheduled" as const, label: "Scheduled (legacy)" }, ...EDITABLE_STATUSES]
      : EDITABLE_STATUSES;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setForm(buildForm(opportunity));
      }}
    >
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" />}>
        <PencilIcon />
        <span className="sr-only">Edit {opportunity.title}</span>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit &quot;{opportunity.title}&quot;</DialogTitle>
          <DialogDescription>
            Every field is editable here, including description and times —
            existing signups are kept.
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto pr-1">
          <div className="grid gap-1.5">
            <Label htmlFor="edit-op-title">Title</Label>
            <Input
              id="edit-op-title"
              value={form.title}
              onChange={(e) => set("title", e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="edit-op-desc">Description</Label>
            <Textarea
              id="edit-op-desc"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="The why + how to coordinate"
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="edit-op-location">Location</Label>
            <Input
              id="edit-op-location"
              value={form.location}
              onChange={(e) => set("location", e.target.value)}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="edit-op-starts">Starts</Label>
              <Input
                id="edit-op-starts"
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => set("startsAt", e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-op-ends">Ends</Label>
              <Input
                id="edit-op-ends"
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => set("endsAt", e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="edit-op-capacity">Capacity</Label>
              <Input
                id="edit-op-capacity"
                type="number"
                min={1}
                value={form.capacity}
                onChange={(e) => set("capacity", e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-op-hours">Hours value</Label>
              <Input
                id="edit-op-hours"
                type="number"
                min={0}
                step={0.5}
                value={form.hoursValue}
                onChange={(e) => set("hoursValue", e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="edit-op-image">Image URL</Label>
            <Input
              id="edit-op-image"
              value={form.imageUrl}
              onChange={(e) => set("imageUrl", e.target.value)}
              placeholder="https://… (leave blank to use the color band)"
            />
          </div>

          <div className="grid gap-1.5">
            <Label>Color</Label>
            <div className="flex gap-2">
              {OPPORTUNITY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={c}
                  onClick={() => set("color", c)}
                  className={cn(
                    "size-6 rounded-full ring-offset-2 ring-offset-background transition-shadow",
                    form.color === c ? "ring-2 ring-foreground" : "hover:ring-2 hover:ring-border",
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="edit-op-status">Status</Label>
            <Select
              value={form.status}
              onValueChange={(v) => set("status", v as OpportunityStatus)}
            >
              <SelectTrigger id="edit-op-status" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statusOptions.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
