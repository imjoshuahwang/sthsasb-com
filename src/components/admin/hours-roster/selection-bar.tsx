"use client";

import { Button } from "@/components/ui/button";
import { selectionLabel, type BulkFailure, type SelectionSummary } from "./model";

/** Count of selected people (with any that search is hiding), plus who failed the last bulk adjust. */
export function SelectionBar({ summary, failed, onClear, onAdjust, onMarkSlips, slipPending }: { summary: SelectionSummary; failed: BulkFailure[]; onClear: () => void; onAdjust: () => void; onMarkSlips?: () => void; slipPending?: boolean }) {
  return <div className="flex flex-col gap-2 border-y border-border bg-primary/10 px-3 py-2">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p aria-live="polite" className="text-sm font-medium text-foreground">{selectionLabel(summary)}</p>
      <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={onClear}>Clear selection</Button>{onMarkSlips && <Button size="sm" variant="outline" onClick={onMarkSlips} disabled={slipPending}>{slipPending ? "Saving…" : "Mark slip received"}</Button>}<Button size="sm" onClick={onAdjust}>{failed.length > 0 ? "Retry adjust" : "Adjust hours"}</Button></div>
    </div>
    {failed.length > 0 && <div role="alert" className="text-sm text-destructive"><p className="font-medium">{failed.length} {failed.length === 1 ? "student" : "students"} did not get the hours and stay selected:</p><ul className="mt-1 list-disc pl-5">{failed.map((student) => <li key={student.email}>{student.name || student.email}</li>)}</ul></div>}
  </div>;
}
