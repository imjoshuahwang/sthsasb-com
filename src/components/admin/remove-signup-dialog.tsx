"use client";

import { useState, useTransition } from "react";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { removeSignupAction } from "@/app/admin/signups/actions";

const REASONS = [
  { value: "no-show", label: "No-show" },
  { value: "cancelled", label: "Cancelled" },
  { value: "other", label: "Other" },
];

export function RemoveSignupDialog({
  signupId,
  studentName,
}: {
  signupId: string;
  studentName: string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("no-show");
  const [pending, startTransition] = useTransition();

  function confirm() {
    startTransition(async () => {
      const result = await removeSignupAction(signupId, reason);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Removed ${studentName}`);
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}>
        Remove
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {studentName}?</DialogTitle>
          <DialogDescription>
            They&apos;ll be pulled from this opportunity and the next
            waitlisted student moves up automatically.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="remove-reason">Reason</Label>
          <Select value={reason} onValueChange={(v) => setReason(v ?? "no-show")}>
            <SelectTrigger id="remove-reason" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {REASONS.map((r) => (
                <SelectItem key={r.value} value={r.value}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={confirm} disabled={pending}>
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
