"use client";

import { useState, useTransition } from "react";
import { PlusIcon } from "lucide-react";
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
  startsAt: "",
  endsAt: "",
  capacity: "8",
  hoursValue: "2",
  color: OPPORTUNITY_COLORS[0],
  status: "open" as CreateStatus,
  publishAt: "",
};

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
      const result = await createOpportunityAction({
        title: form.title.trim(),
        description: form.description.trim(),
        location: form.location.trim(),
        category: form.category,
        startsAt: form.startsAt,
        endsAt: form.endsAt,
        capacity,
        hoursValue,
        color: form.color,
        status: form.status,
        publishAt: form.status === "scheduled" ? form.publishAt || null : null,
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New opportunity</DialogTitle>
        </DialogHeader>

        <div className="flex max-h-[60vh] flex-col gap-3 overflow-y-auto pr-1">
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

          <div className="grid grid-cols-2 gap-3">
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

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="op-starts">Starts</Label>
              <Input
                id="op-starts"
                type="datetime-local"
                value={form.startsAt}
                onChange={(e) => set("startsAt", e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="op-ends">Ends</Label>
              <Input
                id="op-ends"
                type="datetime-local"
                value={form.endsAt}
                onChange={(e) => set("endsAt", e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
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

          <div className="grid grid-cols-2 gap-3">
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
                <Label htmlFor="op-publish">Publish at</Label>
                <Input
                  id="op-publish"
                  type="datetime-local"
                  value={form.publishAt}
                  onChange={(e) => set("publishAt", e.target.value)}
                />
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
