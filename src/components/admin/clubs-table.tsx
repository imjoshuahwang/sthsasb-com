"use client";

import { useMemo, useState } from "react";
import { ArrowDownIcon, ArrowUpIcon, ArrowUpDownIcon } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ClubSubmission } from "@/lib/types";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";

type SortKey = keyof Pick<
  ClubSubmission,
  "clubName" | "advisor1" | "presidentName" | "meetingSchedule" | "meetingLocation" | "schoolYear"
>;

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "clubName", label: "Club" },
  { key: "advisor1", label: "Advisor" },
  { key: "presidentName", label: "President" },
  { key: "meetingSchedule", label: "Meeting" },
  { key: "meetingLocation", label: "Location" },
  { key: "schoolYear", label: "Year" },
];

export function ClubsTable({ clubs }: { clubs: ClubSubmission[] }) {
  const [sortKey, setSortKey] = useState<SortKey>("clubName");
  const [asc, setAsc] = useState(true);

  const sorted = useMemo(() => {
    const copy = [...clubs];
    copy.sort((a, b) => {
      const cmp = String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? ""));
      return asc ? cmp : -cmp;
    });
    return copy;
  }, [clubs, sortKey, asc]);

  function sortBy(key: SortKey) {
    if (key === sortKey) setAsc((a) => !a);
    else {
      setSortKey(key);
      setAsc(true);
    }
  }

  const csvRows = sorted.map((c) => ({
    club: c.clubName,
    advisor1: c.advisor1,
    advisor2: c.advisor2 ?? "",
    presidentName: c.presidentName,
    presidentPhone: c.presidentPhone,
    presidentEmail: c.presidentEmail,
    clubEmail: c.clubEmail ?? "",
    social: c.socialHandle ?? "",
    meetingSchedule: c.meetingSchedule,
    meetingLocation: c.meetingLocation,
    schoolYear: c.schoolYear,
    submittedBy: c.submittedBy,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-base font-medium text-foreground">Club information forms</h2>
          <p className="text-sm text-muted-foreground">
            {clubs.length} submitted this year · read-only
          </p>
        </div>
        <ExportCsvButton rows={csvRows} filename={`asb-clubs-${todayStamp()}.csv`} />
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              {COLUMNS.map((col) => (
                <TableHead key={col.key}>
                  <button
                    type="button"
                    onClick={() => sortBy(col.key)}
                    className="inline-flex items-center gap-1 hover:text-foreground"
                  >
                    {col.label}
                    {sortKey === col.key ? (
                      asc ? (
                        <ArrowUpIcon className="size-3.5" />
                      ) : (
                        <ArrowDownIcon className="size-3.5" />
                      )
                    ) : (
                      <ArrowUpDownIcon className="size-3.5 text-muted-foreground/50" />
                    )}
                  </button>
                </TableHead>
              ))}
              <TableHead>Club email</TableHead>
              <TableHead>President contact</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  No club forms submitted yet.
                </TableCell>
              </TableRow>
            )}
            {sorted.map((c) => (
              <TableRow key={c.id}>
                <TableCell className="font-medium">{c.clubName}</TableCell>
                <TableCell className={cn("text-muted-foreground")}>
                  {c.advisor1}
                  {c.advisor2 ? `, ${c.advisor2}` : ""}
                </TableCell>
                <TableCell>{c.presidentName}</TableCell>
                <TableCell className="text-muted-foreground">{c.meetingSchedule}</TableCell>
                <TableCell className="text-muted-foreground">{c.meetingLocation}</TableCell>
                <TableCell className="text-muted-foreground">{c.schoolYear}</TableCell>
                <TableCell className="text-muted-foreground">{c.clubEmail || "—"}</TableCell>
                <TableCell className="text-muted-foreground">
                  {c.presidentPhone} · {c.presidentEmail}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
