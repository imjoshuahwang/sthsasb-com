"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { requestHoursReviewAction } from "@/components/student/actions";

/**
 * "My hours are wrong" used to be a hallway conversation that Mr. Pham had to
 * hold in his head until he got back to a computer. This turns it into a row
 * on his dashboard with the student's own words attached.
 */
export function HoursReviewDialog({ studentName }: { studentName: string }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const res = await requestHoursReviewAction(detail);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Sent. Mr. Pham sees it on his dashboard.");
      setDetail("");
      setOpen(false);
    });
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <HelpCircle className="size-3.5" /> Something missing?
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ask for an hours review</DialogTitle>
            <DialogDescription>
              Say which shift and roughly when. This goes to Mr. Pham as {studentName} — no reply needed from you.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={detail}
            onChange={(e) => setDetail(e.target.value)}
            placeholder="I worked the snack shack on Aug 29 but it's not showing up."
            rows={4}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>Cancel</Button>
            <Button onClick={submit} disabled={pending || detail.trim().length < 5}>
              {pending ? "Sending…" : "Send to Mr. Pham"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
