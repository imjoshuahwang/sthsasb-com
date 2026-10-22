"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { archiveEventAction, deleteEventAction } from "@/app/admin/actions";

export function DeleteEventDialog({
  eventId,
  eventName,
  shiftCount,
  signupCount,
  open,
  onOpenChange,
}: {
  eventId: string;
  eventName: string;
  shiftCount: number;
  signupCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  // Set when the database refused the delete because of attendance or credit.
  const [refusal, setRefusal] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{eventName}”?</DialogTitle>
          <DialogDescription>
            {refusal ??
              `This removes ${shiftCount} ${shiftCount === 1 ? "shift" : "shifts"}${
                signupCount > 0 ? ` and ${signupCount} signup${signupCount === 1 ? "" : "s"}` : ""
              }. Hours students already earned are kept.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {refusal ? (
            <Button
              loading={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await archiveEventAction(eventId);
                  if (!result.ok) {
                    toast.error(result.error);
                    return;
                  }
                  toast.success(`Archived “${eventName}”`);
                  setRefusal(null);
                  onOpenChange(false);
                })
              }
            >
              {pending ? "Archiving…" : "Archive event"}
            </Button>
          ) : (
            <Button
              variant="destructive"
              loading={pending}
              onClick={() =>
                startTransition(async () => {
                  const result = await deleteEventAction(eventId);
                  if (!result.ok) {
                    if (result.error.includes("Archive it instead")) setRefusal(result.error);
                    else toast.error(result.error);
                    return;
                  }
                  toast.success(`Deleted “${eventName}”`);
                  onOpenChange(false);
                })
              }
            >
              {pending ? "Deleting…" : "Delete event"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
