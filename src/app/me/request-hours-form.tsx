"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { requestHoursAction } from "./actions";

/** Hours ASB didn't track directly — a student's own ask, with a required
 *  justification and an optional voucher note, filed into the triage deck
 *  for an admin to approve or deny. */
export function RequestHoursForm() {
  const [hours, setHours] = useState("");
  const [justification, setJustification] = useState("");
  const [voucherNote, setVoucherNote] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    const parsedHours = Number(hours);
    if (!Number.isFinite(parsedHours) || parsedHours <= 0) {
      toast.error("Enter a positive number of hours.");
      return;
    }
    if (!justification.trim()) {
      toast.error("Tell us what the hours were for.");
      return;
    }
    startTransition(async () => {
      const result = await requestHoursAction({
        hours: parsedHours,
        justification,
        voucherNote: voucherNote || undefined,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Request sent — an admin will review it.");
      setHours("");
      setJustification("");
      setVoucherNote("");
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-[11px] border border-border bg-card p-4">
      <div>
        <h2 className="text-sm font-medium text-foreground">Request hours</h2>
        <p className="text-xs text-muted-foreground">
          For hours earned somewhere ASB didn&apos;t track directly. An admin reviews every request.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="req-hours" className="text-xs">Hours</Label>
        <Input
          id="req-hours"
          type="number"
          step={0.5}
          min={0}
          value={hours}
          onChange={(e) => setHours(e.target.value)}
          className="h-9 w-28"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="req-justification" className="text-xs">Justification</Label>
        <Textarea
          id="req-justification"
          value={justification}
          onChange={(e) => setJustification(e.target.value)}
          placeholder="What did you do, and when?"
          className="min-h-20"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="req-voucher" className="text-xs">Voucher note (optional)</Label>
        <Input
          id="req-voucher"
          value={voucherNote}
          onChange={(e) => setVoucherNote(e.target.value)}
          placeholder="e.g. signed slip with Ms. X"
          className="h-9"
        />
      </div>
      <div>
        <Button size="sm" onClick={submit} disabled={pending}>
          {pending ? "Sending…" : "Submit request"}
        </Button>
      </div>
    </div>
  );
}
