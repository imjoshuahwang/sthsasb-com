"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bulkAdjustHoursAction, undoHoursBatchAction } from "@/app/admin/hours/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import type { StudentHoursRow } from "@/components/admin/student-hours-types";
import type { BulkFailure } from "./model";

/** Adjusts every selected student, including ones the roster search is hiding. */
export function BulkAdjustDialog({ students, hiddenCount, open, onOpenChange, onDone }: { students: StudentHoursRow[]; hiddenCount: number; open: boolean; onOpenChange: (open: boolean) => void; onDone: (failed: BulkFailure[]) => void }) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useAdminAction();

  const [confirming, setConfirming] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [appliedCount, setAppliedCount] = useState(0);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const hours = Number(delta);
  const signed = `${hours >= 0 ? "+" : ""}${hours}h`;

  function close(next: boolean) {
    if (pending) return;
    if (!next) { setDelta(""); setNote(""); setConfirming(false); setBatchId(null); setAttemptId(null); }
    onOpenChange(next);
  }

  function review() {
    if (!Number.isFinite(hours) || hours === 0) { toast.error("Enter a non-zero number of hours."); return; }
    setAttemptId(crypto.randomUUID()); setConfirming(true);
  }

  async function submit() {
    if (!attemptId) return;
    const result = await run(() => bulkAdjustHoursAction(attemptId, students.map((student) => ({ email: student.email, name: student.name })), hours, note));
    if (!result.ok) { toast.error(result.error); return; }
    toast.success(`${result.data.replayed ? "Already applied: " : ""}${signed} for ${result.data.successCount} student${result.data.successCount === 1 ? "" : "s"}`);
    setBatchId(result.data.batchId); setAppliedCount(result.data.successCount); setAttemptId(null); onDone([]);
  }

  async function undo() {
    if (!batchId) return;
    const result = await run(() => undoHoursBatchAction(batchId));
    if (!result.ok) { toast.error(result.error); return; }
    toast.success(`Undid ${result.data.voided} adjustment${result.data.voided === 1 ? "" : "s"}`);
    close(false);
  }

  const noun = students.length === 1 ? "person" : "people";
  return <Dialog open={open} onOpenChange={close}>
    <DialogContent>
      <DialogHeader><DialogTitle>{batchId ? `${signed} applied to ${appliedCount} ${appliedCount === 1 ? "person" : "people"}` : confirming ? `${hours < 0 ? "Remove" : "Add"} ${hours < 0 ? signed.slice(1) : signed} ${hours < 0 ? "from" : "to"} ${students.length} ${noun}?` : `Adjust hours for ${students.length} ${noun}`}</DialogTitle>{!batchId && !confirming && <DialogDescription>Applies the same +/- adjustment and note to everyone selected, including anyone the search is hiding.</DialogDescription>}</DialogHeader>
      {!batchId && <div className="flex flex-col gap-3">
        <div tabIndex={0} role="region" aria-label="Selected students" className="flex max-h-28 flex-col gap-1 overflow-y-auto rounded-md bg-muted p-2 text-xs text-muted-foreground">{students.map((student) => <span key={student.email}>{student.displayLabel}</span>)}</div>
        {confirming && note && <p className="text-xs text-muted-foreground">Note: {note}</p>}
      </div>}
      {!batchId && !confirming && <div className="flex flex-col gap-3">
        {hiddenCount > 0 && <p className="text-xs font-medium text-foreground">{hiddenCount} not shown in the current search, still included.</p>}
        <div className="flex flex-col gap-1.5"><Label htmlFor="bulk-hours-delta">Hours</Label><Input id="bulk-hours-delta" type="number" step={0.5} placeholder="+/- hours" value={delta} onChange={(event) => setDelta(event.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="bulk-hours-note">Note (optional)</Label><Input id="bulk-hours-note" value={note} onChange={(event) => setNote(event.target.value)} /></div>
      </div>}
      <DialogFooter>
        {batchId ? <><Button variant="ghost" onClick={undo} disabled={pending}>{pending ? "Undoing…" : "Undo"}</Button><Button onClick={() => close(false)} disabled={pending}>Done</Button></>
          : confirming ? <><Button variant="ghost" onClick={() => setConfirming(false)} disabled={pending}>Back</Button><Button onClick={submit} disabled={pending}>{pending ? "Saving…" : `Confirm ${signed} for ${students.length}`}</Button></>
          : <Button onClick={review}>{`Adjust ${students.length} ${noun}`}</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
