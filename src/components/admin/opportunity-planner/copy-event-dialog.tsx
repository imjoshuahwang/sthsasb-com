"use client";

// "Do it again next month." One new first date; every shift moves by the same
// whole-day delta, so a three-day event stays three days long. Signups,
// attendance and earned hours are never copied, and the copy lands as a draft
// unless it is explicitly published.

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyEventAction } from "@/app/admin/actions";
import { civilToLocalNoon, todaySchoolDate } from "./planner-model";

export function CopyEventDialog({
  eventId,
  eventName,
  firstDate,
  open,
  onOpenChange,
}: {
  eventId: string;
  eventName: string;
  /** The source's earliest shift date, purely so the form can say what moves. */
  firstDate: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [date, setDate] = useState(firstDate ?? todaySchoolDate());
  const [name, setName] = useState(`${eventName} (copy)`);
  const [pending, startTransition] = useTransition();

  function submit(publish: boolean) {
    startTransition(async () => {
      const result = await copyEventAction({
        eventId,
        firstDate: date,
        name: name.trim() || undefined,
        status: publish ? "open" : "draft",
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Copied to ${result.data.shiftCount} ${result.data.shiftCount === 1 ? "shift" : "shifts"} starting ${format(civilToLocalNoon(date), "MMM d")}${publish ? "" : " (draft)"}`,
      );
      onOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Copy “{eventName}”</DialogTitle>
          <DialogDescription>
            Same shape, new dates. No signups, attendance or hours come with it.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="copy-name">Name</Label>
            <Input id="copy-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="copy-date">New first date</Label>
            <Input id="copy-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            {firstDate ? (
              <p className="text-xs text-muted-foreground">
                Currently starts {format(civilToLocalNoon(firstDate), "EEE, MMM d, yyyy")}. Every other
                shift moves by the same number of days.
              </p>
            ) : null}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="outline" disabled={!date} loading={pending} onClick={() => submit(false)}>
            Copy as draft
          </Button>
          <Button disabled={!date} loading={pending} onClick={() => submit(true)}>
            {pending ? "Copying…" : "Copy and publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
