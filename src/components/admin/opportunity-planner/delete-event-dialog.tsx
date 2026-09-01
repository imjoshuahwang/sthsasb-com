"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { deleteEventAction } from "@/app/admin/actions";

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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="p-4 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{eventName}”?</DialogTitle>
          <DialogDescription>
            This removes {shiftCount} {shiftCount === 1 ? "shift" : "shifts"}
            {signupCount > 0
              ? ` and ${signupCount} signup${signupCount === 1 ? "" : "s"}`
              : ""}
            . Hours students already earned are kept.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await deleteEventAction(eventId);
                if (!result.ok) {
                  toast.error(result.error);
                  return;
                }
                toast.success(`Deleted “${eventName}”`);
                onOpenChange(false);
              })
            }
          >
            {pending ? "Deleting…" : "Delete event"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
