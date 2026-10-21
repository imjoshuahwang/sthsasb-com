"use client";

import { useState } from "react";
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
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import { removeSignupAction } from "@/app/admin/signups/actions";

const REASONS = [
  { value: "no-show", label: "No-show" },
  { value: "cancelled", label: "Cancelled" },
  { value: "other", label: "Other" },
];

/** The server requires the note too; this catches it before the round trip. */
export function removalNoteError(note: string): string | undefined {
  return note.trim() ? undefined : "Add a note so the student knows why this changed.";
}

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
  const [touched, setTouched] = useState(false);
  const { pending, run } = useAdminAction();
  const noteError = removalNoteError(note);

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
      setTouched(false);
    }
  }

  function confirm() {
    if (noteError) {
      setTouched(true);
      return;
    }
    setFeedback(null);
    void run(() => removeSignupAction(signupId, reason, note.trim())).then((result) => {
      if (!result.ok) {
        setFeedback(result.error);
        toast.error(result.error);
        return;
      }
      toast.success(`Removed ${studentName}. The roster has been updated.`);
      handleOpenChange(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger render={<Button variant="ghost" className="min-h-11 sm:min-h-8" />}>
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
          <Label htmlFor="remove-note">Note to student (required)</Label>
          <Textarea
            id="remove-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Explain what changed or why this signup was removed."
            required
            aria-invalid={touched && noteError ? true : undefined}
            aria-describedby="remove-note-help"
          />
          <p id="remove-note-help" className={touched && noteError ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{touched && noteError ? noteError : "This appears in the student's Opportunities tab."}</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)} disabled={pending}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={confirm} loading={pending} disabled={!!noteError && !pending}>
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
