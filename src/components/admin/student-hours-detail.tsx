"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { HistoricalBadge } from "@/components/historical-badge";
import { HISTORICAL_HOURS_LABEL } from "@/lib/data/seed/labels";
import { cn } from "@/lib/utils";
import { adjustHoursAction } from "@/app/admin/hours/actions";
import type { StudentHoursRow } from "./student-hours-types";

const SOURCE_LABEL: Record<StudentHoursRow["entries"][number]["source"], string> = {
  attendance: "Attendance",
  admin_manual: "Manual adjustment",
  gatsby: "Gatsby import",
};

function sourceLabel(entry: StudentHoursRow["entries"][number]): string {
  return entry.historical ? HISTORICAL_HOURS_LABEL : SOURCE_LABEL[entry.source];
}

/**
 * The mutation/detail slot below an expanded hours row. The roster owner only
 * decides whether this is shown; this component owns adjustment feedback.
 */
export function StudentHoursDetail({
  student,
  demoMode,
  onSaved,
}: {
  student: StudentHoursRow;
  demoMode: boolean;
  onSaved?: () => void;
}) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submitAdjustment() {
    const hours = Number(delta);
    if (!Number.isFinite(hours) || hours === 0) {
      setFeedback("Enter a non-zero number of hours.");
      toast.error("Enter a non-zero number of hours.");
      return;
    }
    setFeedback("Saving hours adjustment…");
    startTransition(async () => {
      try {
        const result = await adjustHoursAction(student.email, student.name, hours, note);
        if (!result.ok) {
          setFeedback(result.error);
          toast.error(result.error);
          return;
        }
        const message = `${hours >= 0 ? "+" : ""}${hours}h saved for ${student.displayLabel}.`;
        setFeedback(message);
        toast.success(message);
        onSaved?.();
        setDelta("");
        setNote("");
      } catch {
        const message = "Couldn't save the hours adjustment. Try again.";
        setFeedback(message);
        toast.error(message);
      }
    });
  }

  return (
    <div className="t-hours-details t-m33-history-panel flex flex-col gap-3">
      {student.entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries yet.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {student.entries.map((entry) => (
            <div
              key={entry.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-1.5 text-sm ring-1 ring-foreground/5"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className={cn("font-medium", entry.hours < 0 && "text-destructive")}>
                  {entry.hours >= 0 ? "+" : ""}{entry.hours}h
                </span>
                <span className="text-muted-foreground">
                  {sourceLabel(entry)}
                  {entry.opportunityTitle ? ` — ${entry.opportunityTitle}` : ""}
                  {entry.note ? ` — ${entry.note}` : ""}
                </span>
                {entry.historical ? <HistoricalBadge /> : null}
              </span>
              <span className="text-xs text-muted-foreground">
                {format(new Date(entry.createdAt), "MMM d, yyyy h:mm a")}
              </span>
            </div>
          ))}
        </div>
      )}

      <p
        className={cn("min-h-5 text-xs", pending ? "t-status-pending text-muted-foreground" : feedback?.includes("saved") ? "t-status-success text-emerald-700 dark:text-emerald-400" : feedback ? "text-destructive" : "sr-only")}
        aria-live="polite"
      >
        {pending ? "Saving hours adjustment…" : feedback}
      </p>

      {demoMode ? (
        <p className="text-sm text-muted-foreground">Demo record — adjustments are disabled.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Input type="number" step={0.5} placeholder="+/- hours" value={delta} onChange={(event) => setDelta(event.target.value)} className="h-8 w-28" />
          <Input placeholder="Note (optional)" value={note} onChange={(event) => setNote(event.target.value)} className="h-8 w-56" />
          <Button size="sm" onClick={submitAdjustment} loading={pending} aria-busy={pending}>{pending ? "Saving…" : "Adjust hours"}</Button>
        </div>
      )}
    </div>
  );
}
