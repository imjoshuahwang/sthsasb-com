"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { GRADE_LABELS, type AccountStatus, type GradeLevel } from "@/lib/types";
import { cn } from "@/lib/utils";
import { DEMO_STUDENTS, useDemoMode } from "@/components/admin/admin-experience";

type DirectoryRow = {
  email: string;
  name: string;
  totalHours: number;
  gradeLevel: GradeLevel | null;
  accountStatus?: AccountStatus | "none";
};

export function StudentDirectory({
  students,
  initialFilter,
}: {
  students: DirectoryRow[];
  initialFilter: "all" | "no-hours";
}) {
  const { enabled: demoMode } = useDemoMode();
  const [query, setQuery] = useState("");
  // Sorting the whole roster is intentionally deferred: the field itself
  // updates immediately even when a larger imported roster takes a moment to
  // filter and order, instead of making each keystroke feel sticky.
  const deferredQuery = useDeferredValue(query);
  const [zeroHoursOnly, setZeroHoursOnly] = useState(initialFilter === "no-hours");
  const visibleStudents = demoMode ? DEMO_STUDENTS : students;

  const filtered = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    return visibleStudents
      .filter((s) => (zeroHoursOnly ? s.totalHours === 0 : true))
      .filter((s) => (q ? s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q) : true))
      .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name));
  }, [visibleStudents, deferredQuery, zeroHoursOnly]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          placeholder="Search name or email…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 w-64"
        />
        <button
          type="button"
          onClick={() => setZeroHoursOnly((v) => !v)}
          className={cn(
            "rounded-md border px-3 py-1.5 text-sm transition-colors",
            zeroHoursOnly
              ? "border-primary bg-primary/10 text-foreground"
              : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          Zero hours only
        </button>
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Grade</TableHead>
              <TableHead>Total hours</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  No students match.
                </TableCell>
              </TableRow>
            )}
            {filtered.map((s) => (
              <TableRow key={s.email}>
                <TableCell className="font-medium">
                  <span className="flex items-center gap-1.5">
                    {demoMode ? (
                      <span>{s.name}</span>
                    ) : (
                      <Link href={`/admin/students/${encodeURIComponent(s.email)}`} className="hover:underline">
                        {s.name}
                      </Link>
                    )}
                    {s.accountStatus && s.accountStatus !== "active" && s.accountStatus !== "none" ? (
                      <Badge variant="destructive">
                        {s.accountStatus === "deactivated" ? "Deactivated" : "Deleted"}
                      </Badge>
                    ) : null}
                  </span>
                </TableCell>
                <TableCell className="text-muted-foreground">{s.email}</TableCell>
                <TableCell>
                  {s.gradeLevel ? (
                    GRADE_LABELS[s.gradeLevel]
                  ) : (
                    <span className="text-xs text-muted-foreground">No grade</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{s.totalHours}h</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
