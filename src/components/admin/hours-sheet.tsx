"use client";

import { useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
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
import { type GradeLevel, type HoursEntry } from "@/lib/types";
import { adjustHoursAction } from "@/app/admin/hours/actions";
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

  const visibleStudents = demoMode ? DEMO_HOURS_STUDENTS : students;
  const shown = visibleStudents.filter((s) => (population === "students" ? s.isStudent : !s.isStudent));
  const counts = {
    students: visibleStudents.filter((s) => s.isStudent).length,
    staff: visibleStudents.length - visibleStudents.filter((s) => s.isStudent).length,
  };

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
          <div className="inline-flex items-center gap-1 rounded-lg border border-border bg-muted/40 p-[3px]">
            {(["students", "staff"] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPopulation(p)}
                aria-pressed={population === p}
                className={cn(
                  "rounded-md px-3 py-1 text-sm capitalize transition-colors",
                  population === p
                    ? "bg-card text-foreground shadow-xs"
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

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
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
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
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
                demoMode={demoMode}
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
  demoMode,
}: {
  student: StudentRow;
  open: boolean;
  onToggle: () => void;
  demoMode: boolean;
}) {
  const [delta, setDelta] = useState("");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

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
      setDelta("");
      setNote("");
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
          <Badge variant="secondary">{student.total}h</Badge>
        </TableCell>
      </TableRow>
      {open && (
        <TableRow className="bg-muted/20 hover:bg-muted/20">
          <TableCell colSpan={5} className="whitespace-normal py-3">
            <div className="flex flex-col gap-3">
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
                  <Button size="sm" onClick={submitAdjustment} disabled={pending}>{pending ? "Saving…" : "Adjust hours"}</Button>
                </div>
              )}
            </div>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}
