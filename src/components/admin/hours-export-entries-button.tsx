"use client";

import { useState } from "react";
import { DownloadIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadCsv, todayStamp } from "@/components/admin/csv";
import { getAllHoursEntriesAction } from "@/app/admin/hours/actions";

/** The totals export (ExportCsvButton above) can't leave the transcript-level
 * detail — it's one row per student. This fetches every individual hours
 * entry (attendance + manual adjustments) on click, so it only costs a
 * per-student query when Pham actually wants the detailed file, not on
 * every page load. Scoped to the same semester window as the page it's on,
 * so the detailed export always matches what's on screen. */
export function HoursExportEntriesButton({
  window: hoursWindow,
  semesterId,
}: {
  window?: { startsAt: string; endsAt: string };
  semesterId?: string;
}) {
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    setLoading(true);
    const result = await getAllHoursEntriesAction(hoursWindow);
    setLoading(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const rows = result.data.map((e) => ({
      name: e.studentName,
      email: e.studentEmail,
      hours: e.hours,
      source: e.source,
      opportunity: e.opportunityTitle ?? "",
      note: e.note ?? "",
      createdAt: e.createdAt,
    }));
    if (rows.length === 0) {
      toast.info("No hours entries yet.");
      return;
    }
    const suffix = semesterId ? `${semesterId}-` : "";
    downloadCsv(`asb-hours-entries-${suffix}${todayStamp()}.csv`, rows);
  }

  return (
    <Button variant="outline" size="sm" onClick={handleClick} disabled={loading}>
      <DownloadIcon />
      {loading ? "Preparing…" : "Export entries (detailed)"}
    </Button>
  );
}
