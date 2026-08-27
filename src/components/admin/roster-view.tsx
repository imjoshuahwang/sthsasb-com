"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { SearchIcon } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Semester } from "@/lib/semester";
import { SemesterPicker } from "@/components/admin/semester-picker";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";

type RosterRow = {
  email: string;
  name: string;
  hoursThisSemester: number;
  lastLoginAt: string | null;
};

export function RosterView({
  students,
  semesters,
  selected,
}: {
  students: RosterRow[];
  semesters: Semester[];
  selected: Semester;
}) {
  const [query, setQuery] = useState("");
  const [zeroOnly, setZeroOnly] = useState(false);

  const zeroCount = students.filter((s) => s.hoursThisSemester === 0).length;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((s) => {
      if (zeroOnly && s.hoursThisSemester !== 0) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q);
    });
  }, [query, zeroOnly, students]);

  const csvRows = filtered.map((s) => ({
    name: s.name,
    email: s.email,
    hoursThisSemester: s.hoursThisSemester,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-medium text-foreground">Roster</h2>
          <p className="text-sm text-muted-foreground">
            {students.length} students with an account
          </p>
        </div>
        <SemesterPicker semesters={semesters} selected={selected} />
      </div>

      {zeroCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
          <span className="text-foreground">
            <span className="font-medium tabular-nums">{zeroCount}</span> student
            {zeroCount === 1 ? "" : "s"} with zero hours in {selected.label} — your follow-up list.
          </span>
          <Button
            variant={zeroOnly ? "default" : "outline"}
            size="sm"
            onClick={() => setZeroOnly((v) => !v)}
          >
            {zeroOnly ? "Showing zero-hours only" : "Show zero-hours only"}
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative max-w-sm flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or email…"
            className="pl-8"
            aria-label="Search students by name or email"
          />
        </div>
        <ExportCsvButton rows={csvRows} filename={`asb-roster-${selected.id}-${todayStamp()}.csv`} />
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Hours — {selected.shortLabel}</TableHead>
              <TableHead>Last signed in</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  {students.length === 0 ? "No student accounts yet." : "No students match that search."}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((s) => (
              <TableRow key={s.email}>
                <TableCell className="font-medium">{s.name}</TableCell>
                <TableCell className="text-muted-foreground">{s.email}</TableCell>
                <TableCell>
                  <Badge
                    variant={s.hoursThisSemester === 0 ? "outline" : "secondary"}
                    className="tabular-nums"
                  >
                    {s.hoursThisSemester}h
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {s.lastLoginAt ? format(new Date(s.lastLoginAt), "MMM d, yyyy") : "Never"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
