"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { bulkAdjustHoursAction } from "@/app/admin/hours/actions";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import type { StudentHoursRow } from "@/components/admin/student-hours-types";
import type { BulkFailure } from "./model";

/** Adjusts every selected student, including ones the roster search is hiding. */
export function BulkAdjustDialog({ students, hiddenCount, open, onOpenChange, onDone }: { students: StudentHoursRow[]; hiddenCount: number; open: boolean; onOpenChange: (open: boolean) => void; onDone: (failed: BulkFailure[]) => void }) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useAdminAction();

  async function submit() {
    const hours = Number(delta);
    if (!Number.isFinite(hours) || hours === 0) { toast.error("Enter a non-zero number of hours."); return; }
    const result = await run(() => bulkAdjustHoursAction(students.map((student) => ({ email: student.email, name: student.name })), hours, note));
    if (!result.ok) { toast.error(result.error); return; }
    const { successCount, failed } = result.data;
    const signed = `${hours >= 0 ? "+" : ""}${hours}h`;
    if (failed.length > 0) toast.error(`${signed} applied to ${successCount}, ${failed.length} failed.`);
    else toast.success(`${signed} for ${successCount} student${successCount === 1 ? "" : "s"}`);
    setDelta(""); setNote(""); onOpenChange(false); onDone(failed);
  }

  const noun = students.length === 1 ? "person" : "people";
  return <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
    <DialogContent>
      <DialogHeader><DialogTitle>Adjust hours for {students.length} {noun}</DialogTitle><DialogDescription>Applies the same +/- adjustment and note to everyone selected, including anyone the search is hiding.</DialogDescription></DialogHeader>
      <div className="flex flex-col gap-3">
        <div tabIndex={0} role="region" aria-label="Selected students" className="flex max-h-28 flex-col gap-1 overflow-y-auto rounded-md bg-muted p-2 text-xs text-muted-foreground">{students.map((student) => <span key={student.email}>{student.displayLabel}</span>)}</div>
        {hiddenCount > 0 && <p className="text-xs font-medium text-foreground">{hiddenCount} not shown in the current search, still included.</p>}
        <div className="flex flex-col gap-1.5"><Label htmlFor="bulk-hours-delta">Hours</Label><Input id="bulk-hours-delta" type="number" step={0.5} placeholder="+/- hours" value={delta} onChange={(event) => setDelta(event.target.value)} /></div>
        <div className="flex flex-col gap-1.5"><Label htmlFor="bulk-hours-note">Note (optional)</Label><Input id="bulk-hours-note" value={note} onChange={(event) => setNote(event.target.value)} /></div>
      </div>
      <DialogFooter><Button onClick={submit} disabled={pending}>{pending ? "Saving…" : `Adjust ${students.length} ${noun}`}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
