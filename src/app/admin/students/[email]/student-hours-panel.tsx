"use client";

import { useState } from "react";
import { schoolMonthDayYearTime } from "@/lib/school-format";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adjustHoursAction } from "@/app/admin/hours/actions";
import { HistoricalBadge } from "@/components/historical-badge";
import { HISTORICAL_HOURS_LABEL } from "@/lib/data/seed/labels";
import type { HoursEntry } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import { hoursPreview } from "@/components/admin/student-detail-model";

const SOURCE_LABEL: Record<HoursEntry["source"], string> = {
  attendance: "Attendance",
  admin_manual: "Manual adjustment",
  gatsby: "Gatsby import",
};

/** Imported rows carry source: "admin_manual" (the historical import wrote them that
 *  way) but historical: true — show the shared historical string instead of
 *  "Manual adjustment" so they never read as something the ASB advisor typed by hand. */
function sourceLabel(e: HoursEntry): string {
  return e.historical ? HISTORICAL_HOURS_LABEL : SOURCE_LABEL[e.source];
}

/** Hours history + add-hours form for one student — adapted from the
 *  per-row expansion in hours-sheet.tsx, now scoped to its own page instead
 *  of a table row. */
export function StudentHoursPanel({
  email,
  name,
  total,
  entries,
}: {
  email: string;
  name: string;
  total: number;
  entries: HoursEntry[];
}) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const { pending, run } = useAdminAction();
  const preview = hoursPreview(total, delta);

  async function submit() {
    const hours = Number(delta);
    if (!Number.isFinite(hours) || hours === 0) {
      toast.error("Enter a non-zero number of hours.");
      return;
    }
    const result = await run(() => adjustHoursAction(email, hours, note, crypto.randomUUID()));
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(`${hours >= 0 ? "+" : ""}${hours}h for ${name}`);
    setDelta("");
    setNote("");
  }

  return (
    <div className="flex flex-col gap-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <Input
          type="number"
          step={0.5}
          placeholder="+/- hours"
          value={delta}
          onChange={(e) => setDelta(e.target.value)}
          className="h-8 w-28 shrink-0"
        />
        <Input
          placeholder="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="h-8 min-w-40 flex-1"
        />
        <Button size="sm" type="submit" loading={pending} className="shrink-0">
          {pending ? "Saving…" : "Add hours"}
        </Button>
      </form>
      <p className="min-h-5 text-sm text-muted-foreground" aria-live="polite">{preview ?? "\u00a0"}</p>

      <h3 className="text-sm font-medium text-foreground">Hours history</h3>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">No entries yet.</p>
      ) : (
        <div className="flex flex-col gap-1.5">
          {entries.map((e) => (
            <div
              key={e.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-muted/20 px-3 py-1.5 text-sm ring-1 ring-foreground/5"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className={cn("font-medium", e.hours < 0 && "text-destructive")}>
                  {e.hours >= 0 ? "+" : ""}
                  {e.hours}h
                </span>
                <span className="text-muted-foreground">
                  {sourceLabel(e)}
                  {e.opportunityTitle ? ` — ${e.opportunityTitle}` : ""}
                  {e.note ? ` — ${e.note}` : ""}
                </span>
                {e.historical ? <HistoricalBadge /> : null}
              </span>
              <span className="text-xs text-muted-foreground">
                {schoolMonthDayYearTime(e.createdAt)}
              </span>
            </div>
          ))}
        </div>
      )}

    </div>
  );
}
