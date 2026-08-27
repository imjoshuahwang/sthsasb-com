"use client";

import { useState, useTransition } from "react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { GRADE_LABELS, GRADE_LEVELS, type GradeLevel, type HoursEntry } from "@/lib/types";
import { adjustHoursAction } from "@/app/admin/hours/actions";
import { setStudentGradeAction } from "@/app/admin/actions";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";

type StudentRow = {
  email: string;
  name: string;
  gradeLevel: GradeLevel | null;
  /** False for staff/admin accounts — they get no grade and never rank. */
  isStudent: boolean;
  total: number;
  entries: HoursEntry[];
};

// A Select can't hold a null value, so "no grade on file" needs a token.
const NO_GRADE = "none";

const SOURCE_LABEL: Record<HoursEntry["source"], string> = {
  attendance: "Attendance",
  admin_manual: "Manual adjustment",
  gatsby: "Gatsby import",
};

export function HoursSheet({ students }: { students: StudentRow[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  function toggle(email: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  const csvRows = students.map((s) => ({
    name: s.name,
    email: s.email,
    grade: s.gradeLevel ?? "",
    totalHours: s.total,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium text-foreground">Hours</h2>
        <ExportCsvButton rows={csvRows} filename={`asb-hours-${todayStamp()}.csv`} />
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
            {students.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  No students yet.
                </TableCell>
              </TableRow>
            )}
            {students.map((s) => (
              <StudentRows
                key={s.email}
                student={s}
                open={expanded.has(s.email)}
                onToggle={() => toggle(s.email)}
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
}: {
  student: StudentRow;
  open: boolean;
  onToggle: () => void;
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
      toast.success(`${hours >= 0 ? "+" : ""}${hours}h for ${student.name}`);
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
        <TableCell className="font-medium">{student.name}</TableCell>
        <TableCell className="text-muted-foreground">{student.email}</TableCell>
        <TableCell onClick={(e) => e.stopPropagation()}>
          {student.isStudent ? (
            <GradePicker student={student} />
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
                      <span className="flex items-center gap-2">
                        <span className={cn("font-medium", e.hours < 0 && "text-destructive")}>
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
                <Input
                  type="number"
                  step={0.5}
                  placeholder="+/- hours"
                  value={delta}
                  onChange={(e) => setDelta(e.target.value)}
                  className="h-8 w-28"
                />
                <Input
                  placeholder="Note (optional)"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="h-8 w-56"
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

/** The only place a student's grade level is set. Class standings read it. */
function GradePicker({ student }: { student: StudentRow }) {
  const [pending, startTransition] = useTransition();

  function change(value: string) {
    const gradeLevel = value === NO_GRADE ? null : (Number(value) as GradeLevel);
    startTransition(async () => {
      const result = await setStudentGradeAction({
        email: student.email,
        name: student.name,
        gradeLevel,
      });
      if (!result.ok) toast.error(result.error);
    });
  }

  return (
    <Select
      value={student.gradeLevel ? String(student.gradeLevel) : NO_GRADE}
      onValueChange={(v) => change((v as string) ?? NO_GRADE)}
      disabled={pending}
    >
      <SelectTrigger size="sm" className="h-7 w-32">
        <SelectValue>
          {student.gradeLevel ? GRADE_LABELS[student.gradeLevel] : "No grade"}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_GRADE}>No grade</SelectItem>
        {GRADE_LEVELS.map((g) => (
          <SelectItem key={g} value={String(g)}>
            {GRADE_LABELS[g]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
