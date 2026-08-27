"use client";

import { useMemo, useState, useTransition } from "react";
import { format } from "date-fns";
import { ChevronDownIcon, ChevronRightIcon, SearchIcon } from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { HoursEntry } from "@/lib/types";
import type { Semester } from "@/lib/semester";
import { adjustHoursAction, getStudentEntriesAction } from "@/app/admin/hours/actions";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { HoursExportEntriesButton } from "@/components/admin/hours-export-entries-button";
import { SemesterPicker } from "@/components/admin/semester-picker";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";

type StudentRow = { email: string; name: string; total: number };

const SOURCE_LABEL: Record<HoursEntry["source"], string> = {
  attendance: "Attendance",
  admin_manual: "Manual adjustment",
};

export function HoursSheet({
  students,
  semesters,
  selected,
}: {
  students: StudentRow[];
  semesters: Semester[];
  selected: Semester;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  // Entries are only ever fetched for a student once their row is expanded —
  // undefined = never fetched, "loading" = fetch in flight, array = loaded.
  const [entriesByEmail, setEntriesByEmail] = useState<Record<string, HoursEntry[] | "loading">>({});
  const hoursWindow = { startsAt: selected.startsAt, endsAt: selected.endsAt };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => s.name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q));
  }, [query, students]);

  function toggle(email: string) {
    const wasOpen = expanded.has(email);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (wasOpen) next.delete(email);
      else next.add(email);
      return next;
    });
    if (!wasOpen && !(email in entriesByEmail)) {
      setEntriesByEmail((cur) => ({ ...cur, [email]: "loading" }));
      getStudentEntriesAction(email, hoursWindow).then((result) => {
        setEntriesByEmail((cur) => ({ ...cur, [email]: result.ok ? result.data : [] }));
        if (!result.ok) toast.error(result.error);
      });
    }
  }

  const csvRows = filtered.map((s) => ({
    name: s.name,
    email: s.email,
    totalHours: s.total,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-medium text-foreground">Hours</h2>
          <p className="text-sm text-muted-foreground">
            {filtered.length} of {students.length} students with hours or signups
          </p>
        </div>
        <SemesterPicker semesters={semesters} selected={selected} />
      </div>

      <div className="rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
        Hours reset each semester — <span className="font-medium text-foreground">{selected.label}</span> shown.
      </div>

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
        <div className="flex items-center gap-2">
          <ExportCsvButton
            rows={csvRows}
            filename={`asb-hours-${selected.id}-${todayStamp()}.csv`}
            label="Export totals"
          />
          <HoursExportEntriesButton window={hoursWindow} semesterId={selected.id} />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-6"></TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Total hours</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  {students.length === 0
                    ? "No students yet — hours show up here once someone signs up or is marked attended."
                    : "No students match that search."}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((s) => (
              <StudentRows
                key={s.email}
                student={s}
                open={expanded.has(s.email)}
                onToggle={() => toggle(s.email)}
                entries={entriesByEmail[s.email]}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function StudentRows({
  student,
  open,
  onToggle,
  entries,
}: {
  student: StudentRow;
  open: boolean;
  onToggle: () => void;
  entries: HoursEntry[] | "loading" | undefined;
}) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [pending, startTransition] = useTransition();

  function submitAdjustment() {
    const hours = Number(delta);
    if (!Number.isFinite(hours) || hours === 0) {
      toast.error("Enter a non-zero number of hours (use a minus sign to subtract).");
      return;
    }
    startTransition(async () => {
      const result = await adjustHoursAction(
        student.email,
        student.name,
        hours,
        note,
        occurredAt || undefined,
      );
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${hours >= 0 ? "+" : ""}${hours}h for ${student.name}`);
      setDelta("");
      setNote("");
      setOccurredAt("");
    });
  }

  return (
    <>
      <TableRow
        className="cursor-pointer"
        onClick={onToggle}
        aria-expanded={open}
      >
        <TableCell>
          {open ? (
            <ChevronDownIcon className="size-4 text-muted-foreground" />
          ) : (
            <ChevronRightIcon className="size-4 text-muted-foreground" />
          )}
        </TableCell>
        <TableCell className="font-medium">{student.name}</TableCell>
        <TableCell className="text-muted-foreground">{student.email}</TableCell>
        <TableCell>
          <Badge variant="secondary" className="tabular-nums">
            {student.total}h
          </Badge>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={4} className="whitespace-normal py-3">
            <div className="flex flex-col gap-3">
              {entries === "loading" || entries === undefined ? (
                <p className="text-sm text-muted-foreground">Loading entries…</p>
              ) : entries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No entries yet.</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {entries.map((e) => (
                    <div
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-1.5 text-sm ring-1 ring-foreground/5"
                    >
                      <span className="flex items-center gap-2">
                        <span className={cn("font-medium tabular-nums", e.hours < 0 && "text-destructive")}>
                          {e.hours >= 0 ? "+" : ""}
                          {e.hours}h
                        </span>
                        <span className="text-muted-foreground">
                          {SOURCE_LABEL[e.source]}
                          {e.opportunityTitle ? ` — ${e.opportunityTitle}` : ""}
                          {e.note ? ` — ${e.note}` : ""}
                        </span>
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(e.createdAt), "MMM d, yyyy h:mm a")}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div
                className="flex flex-wrap items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                <label htmlFor={`adjust-hours-${student.email}`} className="sr-only">
                  Adjust hours for {student.name}
                </label>
                <Input
                  id={`adjust-hours-${student.email}`}
                  type="number"
                  step={0.5}
                  placeholder="+/- hours"
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  className="h-8 w-28"
                />
                <label htmlFor={`adjust-note-${student.email}`} className="sr-only">
                  Note for this adjustment
                </label>
                <Input
                  id={`adjust-note-${student.email}`}
                  placeholder="Note (optional)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="h-8 w-56"
                />
                <label htmlFor={`adjust-date-${student.email}`} className="sr-only">
                  Date this adjustment happened (optional — defaults to today)
                </label>
                <Input
                  id={`adjust-date-${student.email}`}
                  type="date"
                  value={occurredAt}
                  onChange={(e) => setOccurredAt(e.target.value)}
                  title="Backdate this adjustment (optional — defaults to today, which semester it lands in follows this date)"
                  className="h-8 w-36"
                />
                <Button size="sm" onClick={submitAdjustment} disabled={pending}>
                  {pending ? "Saving…" : "Adjust hours"}
                </Button>
              </div>
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
