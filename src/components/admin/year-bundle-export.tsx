"use client";

import { Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { downloadCsv, todayStamp } from "@/components/admin/csv";

/**
 * A single CSV keeps the year-end handoff portable without introducing a ZIP
 * dependency. `section` makes the three datasets separable in Sheets.
 */
export function YearBundleExport({
  students,
  paperwork,
  meetings,
}: {
  students: Record<string, unknown>[];
  paperwork: Record<string, unknown>[];
  meetings: Record<string, unknown>[];
}) {
  const rows = [
    ...students.map((row) => ({ section: "hours-by-student", name: row.name, email: row.email, totalHours: row.totalHours, entries: row.entries, id: "", kind: "", club: "", summary: "", status: "", amount: "", meeting: "", date: "", location: "", present: "", absent: "" })),
    ...paperwork.map((row) => ({ section: "paperwork-index", name: "", email: "", totalHours: "", entries: "", id: row.id, kind: row.kind, club: row.club, summary: row.summary, status: row.status, amount: row.amount, meeting: row.meeting, date: "", location: "", present: "", absent: "" })),
    ...meetings.map((row) => ({ section: "meetings", name: "", email: "", totalHours: "", entries: "", id: "", kind: "", club: "", summary: "", status: "", amount: "", meeting: row.number, date: row.date, location: row.location, present: row.present, absent: row.absent })),
  ];

  return (
    <Button variant="outline" size="sm" onClick={() => downloadCsv(`asb-year-bundle-${todayStamp()}.csv`, rows)}>
      <Archive />Export year bundle
    </Button>
  );
}
