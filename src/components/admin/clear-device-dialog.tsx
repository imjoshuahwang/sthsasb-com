"use client";

import { useState } from "react";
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
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import { clearCheckinDeviceAction } from "@/app/admin/signups/actions";

export function clearDeviceReasonError(reason: string): string | undefined {
  return reason.trim() ? undefined : "Add a reason for clearing this phone.";
}

export function ClearDeviceDialog({ signupId, studentName }: { signupId: string; studentName: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const { pending, run } = useAdminAction();
  const reasonError = clearDeviceReasonError(reason);
  const done = feedback?.ok === true;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setReason("");
      setFeedback(null);
    }
  }

  function confirm() {
    if (reasonError) return;
    setFeedback(null);
    void run(() => clearCheckinDeviceAction(signupId, reason.trim())).then((result) => {
      setFeedback(
        result.ok
          ? { ok: true, message: `Phone cleared for ${studentName}.` }
          : { ok: false, message: result.error },
      );
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="ghost" className="min-h-11 sm:min-h-8" />}>
        Clear phone
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Clear {studentName}&apos;s phone</DialogTitle>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor={`clear-device-${signupId}`}>Reason</Label>
          <Input
            id={`clear-device-${signupId}`}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            required
            disabled={done}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            {done ? "Close" : "Cancel"}
          </Button>
          {!done && (
            <Button onClick={confirm} loading={pending} disabled={!!reasonError && !pending}>
              {pending ? "Clearing…" : "Clear phone"}
            </Button>
          )}
        </DialogFooter>
        <p
          className={feedback?.ok ? "min-h-5 text-xs text-foreground" : "min-h-5 text-xs text-destructive"}
          role="status"
          aria-live="polite"
        >
          {feedback?.message}
        </p>
      </DialogContent>
    </Dialog>
  );
}
