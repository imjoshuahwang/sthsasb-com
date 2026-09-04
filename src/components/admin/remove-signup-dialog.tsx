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
import { Textarea } from "@/components/ui/textarea";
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
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Closing by any path — Cancel, backdrop/Escape (via Dialog's
  // onOpenChange), or a successful submit — should drop the reason back to
  // its default so the next time this dialog opens (for the same or a
  // different student) it doesn't silently carry over the last selection.
  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setReason("no-show");
      setNote("");
      setFeedback(null);
    }
  }

  function confirm() {
    setFeedback("Removing signup…");
    startTransition(async () => {
      try {
        const result = await removeSignupAction(signupId, reason, note);
        if (!result.ok) {
          setFeedback(result.error);
          toast.error(result.error);
          return;
        }
        toast.success(`Removed ${studentName}. The roster has been updated.`);
        handleOpenChange(false);
      } catch {
        const message = "Couldn't remove this signup. Try again.";
        setFeedback(message);
        toast.error(message);
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="ghost" size="sm" />}>
        Remove
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Remove {studentName} from this opportunity?</DialogTitle>
          <DialogDescription>
            This cancels their signup and may promote the next waitlisted student.
            You cannot restore the signup from this screen.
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
        <div className="grid gap-1.5">
          <Label htmlFor="remove-note">Note to student</Label>
          <Textarea
            id="remove-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Explain what changed or why this signup was removed."
            required
          />
          <p className="text-xs text-muted-foreground">This appears in the student&apos;s Opportunities tab.</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={confirm} loading={pending}>
            {pending ? "Removing…" : "Remove"}
          </Button>
        </DialogFooter>
        <p className="min-h-5 text-xs text-destructive" role="status" aria-live="polite">
          {feedback}
        </p>
      </DialogContent>
    </Dialog>
  );
}
