"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ChevronRightIcon } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { type GradeLevel, type HoursEntry } from "@/lib/types";
import { adjustHoursAction, bulkAdjustHoursAction } from "@/app/admin/hours/actions";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { GradePicker } from "@/components/admin/grade-picker";
import { HistoricalBadge } from "@/components/historical-badge";
import { HISTORICAL_HOURS_LABEL } from "@/lib/data/seed/labels";
import { cn } from "@/lib/utils";
import { DEMO_HOURS_STUDENTS, useDemoMode } from "@/components/admin/admin-experience";

type StudentRow = {
  email: string;
  /** Raw roster name — what an adjustment is recorded against. */
  name: string;
  /** Same name, cased the way the public board cases it. Display only. */
  displayLabel: string;
  gradeLevel: GradeLevel | null;
  /** False for staff/admin accounts — they get no grade and never rank. */
  isStudent: boolean;
  total: number;
  entries: HoursEntry[];
};

type Population = "students" | "staff";

const SOURCE_LABEL: Record<HoursEntry["source"], string> = {
  attendance: "Attendance",
  admin_manual: "Manual adjustment",
  gatsby: "Gatsby import",
};

/** Imported rows carry source: "admin_manual" (importRoster wrote them that
 *  way) but historical: true — show the shared historical string instead of
 *  "Manual adjustment" so they never read as something Mr. Pham typed by hand. */
function sourceLabel(e: HoursEntry): string {
  return e.historical ? HISTORICAL_HOURS_LABEL : SOURCE_LABEL[e.source];
}

/**
 * One population at a time. The rows arrive sorted by hours descending, and
 * staff hold 2657 of the 2965 logged hours — so an unsplit table put six
 * teachers above the highest student and buried the people this page exists to
 * manage. The tabs are the same split the leaderboard uses, by email domain.
 */
export function HoursSheet({ students }: { students: StudentRow[] }) {
  const { enabled: demoMode } = useDemoMode();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // The sidebar's two Hours sub-tabs (src/lib/nav.ts) are just links to
  // ?tab=students / ?tab=staff, and treat an absent param as "students" —
  // reading straight off the URL instead of local state is what makes
  // clicking a sub-tab actually switch this table instead of only
  // highlighting the sidebar.
  const population: Population = searchParams.get("tab") === "staff" ? "staff" : "students";

  function setPopulation(next: Population) {
    if (next === population) return;
    setSelected(new Set());
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  }

  function toggle(email: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  function toggleSelect(email: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  const visibleStudents = demoMode ? DEMO_HOURS_STUDENTS : students;
  const shown = visibleStudents.filter((s) => (population === "students" ? s.isStudent : !s.isStudent));
  const counts = {
    students: visibleStudents.filter((s) => s.isStudent).length,
    staff: visibleStudents.length - visibleStudents.filter((s) => s.isStudent).length,
  };

  const allShownSelected = shown.length > 0 && shown.every((s) => selected.has(s.email));
  const someShownSelected = shown.some((s) => selected.has(s.email));

  function toggleSelectAll() {
    setSelected((prev) => {
      const next = new Set(prev);
      if (allShownSelected) {
        for (const s of shown) next.delete(s.email);
      } else {
        for (const s of shown) next.add(s.email);
      }
      return next;
    });
  }

  const selectedStudents = shown.filter((s) => selected.has(s.email));

  // Export follows the tab: "hours" of everyone was never a sheet anyone wanted.
  const csvRows = shown.map((s) => ({
    name: s.displayLabel,
    email: s.email,
    grade: s.gradeLevel ?? "",
    totalHours: s.total,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-medium text-foreground">Hours</h2>
          <div className="relative inline-grid grid-cols-2 rounded-lg border border-border bg-muted/40 p-[3px]">
            <span
              aria-hidden="true"
              className="t-hours-population-indicator"
              style={{ transform: `translateX(${population === "students" ? 0 : 100}%)` }}
            />
            {(["students", "staff"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPopulation(p)}
                aria-pressed={population === p}
                className={cn(
                  "relative z-[1] rounded-md px-3 py-1 text-sm capitalize transition-colors",
                  population === p
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {p} ({counts[p]})
              </button>
            ))}
          </div>
        </div>
        <ExportCsvButton
          rows={csvRows}
          filename={`asb-hours-${population}-${todayStamp()}.csv`}
        />
      </div>

      {someShownSelected && !demoMode && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-blue-500/10 px-3 py-2 ring-1 ring-blue-500/20">
          <div className="flex items-center gap-2 text-sm font-medium text-blue-700 dark:text-blue-400">
            <Badge className="bg-blue-600 text-white dark:bg-blue-500">{selectedStudents.length}</Badge>
            selected
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
              Clear
            </Button>
            <Button size="sm" onClick={() => setBulkDialogOpen(true)}>
              Adjust hours
            </Button>
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-8">
                {!demoMode && shown.length > 0 && (
                  <Checkbox
                    checked={allShownSelected}
                    indeterminate={!allShownSelected && someShownSelected}
                    onCheckedChange={toggleSelectAll}
                    aria-label={`Select all ${population}`}
                  />
                )}
              </TableHead>
              <TableHead className="w-6"></TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Grade</TableHead>
              <TableHead>Total hours</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No {population === "students" ? "students" : "staff accounts"} yet.
                </TableCell>
              </TableRow>
            )}
            {shown.map((s) => (
              <StudentRows
                key={s.email}
                student={s}
                open={expanded.has(s.email)}
                onToggle={() => toggle(s.email)}
                selected={selected.has(s.email)}
                onToggleSelect={() => toggleSelect(s.email)}
                demoMode={demoMode}
              />
            ))}
          </TableBody>
        </Table>
      </div>

      <BulkAdjustDialog
        students={selectedStudents}
        open={bulkDialogOpen}
        onOpenChange={setBulkDialogOpen}
        onSuccess={() => setSelected(new Set())}
      />
    </div>
  );
}

function BulkAdjustDialog({
  students,
  open,
  onOpenChange,
  onSuccess,
}: {
  students: StudentRow[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    const hours = Number(delta);
    if (!Number.isFinite(hours) || hours === 0) {
      toast.error("Enter a non-zero number of hours.");
      return;
    }
    startTransition(async () => {
      const result = await bulkAdjustHoursAction(
        students.map((s) => ({ email: s.email, name: s.name })),
        hours,
        note,
      );
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { successCount, failed } = result.data;
      if (failed.length > 0) {
        toast.error(`${hours >= 0 ? "+" : ""}${hours}h applied to ${successCount}, ${failed.length} failed.`);
      } else {
        toast.success(`${hours >= 0 ? "+" : ""}${hours}h for ${successCount} student${successCount === 1 ? "" : "s"}`);
      }
      setDelta("");
      setNote("");
      onOpenChange(false);
      onSuccess();
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Adjust hours for {students.length} {students.length === 1 ? "person" : "people"}
          </DialogTitle>
          <DialogDescription>
            Applies the same +/- adjustment and note to everyone selected.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <div className="flex max-h-28 flex-col gap-1 overflow-y-auto rounded-md bg-muted/40 p-2 text-xs text-muted-foreground">
            {students.map((s) => (
              <span key={s.email}>{s.displayLabel}</span>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bulk-hours-delta">Hours</Label>
            <Input
              id="bulk-hours-delta"
              type="number"
              step={0.5}
              placeholder="+/- hours"
              value={delta}
              onChange={(e) => setDelta(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="bulk-hours-note">Note (optional)</Label>
            <Input id="bulk-hours-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={pending}>
            {pending ? "Saving…" : `Adjust ${students.length} ${students.length === 1 ? "person" : "people"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function StudentRows({
  student,
  open,
  onToggle,
  selected,
  onToggleSelect,
  demoMode,
}: {
  student: StudentRow;
  open: boolean;
  onToggle: () => void;
  selected: boolean;
  onToggleSelect: () => void;
  demoMode: boolean;
}) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [totalUpdated, setTotalUpdated] = useState(false);

  function submitAdjustment() {
    const hours = Number(delta);
    if (!Number.isFinite(hours) || hours === 0) {
      toast.error("Enter a non-zero number of hours.");
      return;
    }
    startTransition(async () => {
      const result = await adjustHoursAction(student.email, student.name, hours, note);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${hours >= 0 ? "+" : ""}${hours}h for ${student.displayLabel}`);
      setTotalUpdated(true);
      window.setTimeout(() => setTotalUpdated(false), 500);
      setDelta("");
      setNote("");
    });
  }

  return (
    <>
      <TableRow
        className={cn("cursor-pointer", selected && "bg-blue-500/10 hover:bg-blue-500/15")}
        onClick={onToggle}
        aria-expanded={open}
        data-selected={selected || undefined}
      >
        <TableCell onClick={(e) => e.stopPropagation()}>
          {!demoMode && (
            <Checkbox
              checked={selected}
              onCheckedChange={onToggleSelect}
              aria-label={`Select ${student.displayLabel}`}
            />
          )}
        </TableCell>
        <TableCell>
          <ChevronRightIcon className={cn("size-4 text-muted-foreground transition-transform duration-150", open && "rotate-90")} />
        </TableCell>
        {/* displayLabel, not name: one person renders one way everywhere. The
            raw roster casing ("timothy trotto") read as a different man from the
            "Timothy T." on the board. */}
        <TableCell className="font-medium">{student.displayLabel}</TableCell>
        <TableCell className="text-muted-foreground">{student.email}</TableCell>
        <TableCell onClick={(e) => e.stopPropagation()}>
          {student.isStudent ? (
            demoMode ? (
              <span className="text-xs text-muted-foreground">Demo student</span>
            ) : (
              <GradePicker
                email={student.email}
                name={student.name}
                gradeLevel={student.gradeLevel}
              />
            )
          ) : (
            <span className="text-xs text-muted-foreground">Staff</span>
          )}
        </TableCell>
        <TableCell>
          <Badge variant="secondary" className={totalUpdated ? "t-status-success" : undefined}>{student.total}h</Badge>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={6} className="whitespace-normal py-3">
            <div className="t-hours-details flex flex-col gap-3">
              {student.entries.length === 0 ? (
                <p className="text-sm text-muted-foreground">No entries yet.</p>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {student.entries.map((e) => (
                    <div
                      key={e.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-1.5 text-sm ring-1 ring-foreground/5"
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
                        {format(new Date(e.createdAt), "MMM d, yyyy h:mm a")}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {demoMode ? (
                <p className="text-sm text-muted-foreground">Demo record — adjustments are disabled.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2" onClick={(e) => e.stopPropagation()}>
                  <Input type="number" step={0.5} placeholder="+/- hours" value={delta} onChange={(e) => setDelta(e.target.value)} className="h-8 w-28" />
                  <Input placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} className="h-8 w-56" />
                  <Button size="sm" onClick={submitAdjustment} loading={pending}>{pending ? "Saving…" : "Adjust hours"}</Button>
                </div>
              )}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
