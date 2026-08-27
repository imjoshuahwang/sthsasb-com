"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { ChevronDownIcon, ChevronRightIcon, Minus, Plus, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { EmptyState } from "@/components/shell/empty-state";
import { todayStamp } from "@/components/admin/csv";
import { adjustHoursAction } from "@/app/admin/hours/actions";
import { bestScore } from "@/lib/search";
import { cn } from "@/lib/utils";
import { useSlashFocus } from "@/lib/hooks/use-slash-focus";

export interface StudentHoursEntry {
  id: string;
  hours: number;
  source: string;
  opportunityTitle: string | null;
  note: string | null;
  createdAt: string;
}
export interface StudentHoursRow {
  email: string;
  name: string;
  total: number;
  entries: StudentHoursEntry[];
}

const SOURCE_LABEL: Record<string, string> = {
  attendance: "Attendance",
  admin_manual: "Manual adjustment",
  gatsby: "Gatsby import",
};

export function HoursSheet({ students }: { students: StudentHoursRow[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const searchRef = useSlashFocus();

  const shown = useMemo(() => {
    if (!query.trim()) return students;
    return students.filter((s) => bestScore([s.name, s.email], query.trim()) > 0.45);
  }, [students, query]);

  function toggle(email: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(email)) next.delete(email);
      else next.add(email);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="print-controls flex flex-wrap items-center justify-between gap-2">
        <label className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg px-2.5 ring-1 ring-border focus-within:ring-2 focus-within:ring-foreground/70 sm:max-w-xs">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a student  /"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
        <ExportCsvButton
          rows={shown.map((s) => ({ name: s.name, email: s.email, totalHours: s.total }))}
          filename={`asb-hours-${todayStamp()}.csv`}
        />
      </div>

      {shown.length === 0 ? (
        <EmptyState title="No students match that." hint="Everyone who has ever signed up or been credited appears here." />
      ) : (
        <div className="overflow-hidden rounded-xl ring-1 ring-border">
          {shown.map((s) => (
            <StudentBlock key={s.email} student={s} open={expanded.has(s.email)} onToggle={() => toggle(s.email)} />
          ))}
        </div>
      )}
    </div>
  );
}

function StudentBlock({
  student,
  open,
  onToggle,
}: {
  student: StudentHoursRow;
  open: boolean;
  onToggle: () => void;
}) {
  const [delta, setDelta] = useState(1);
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  /**
   * Adjustments are whole hours, stepped with + and −. A free-text number box
   * accepted "1.5" and then silently rounded it, which is worse than not
   * offering the half hour at all.
   */
  function apply(signedHours: number) {
    if (signedHours === 0) {
      toast.error("Pick a non-zero number of hours.");
      return;
    }
    startTransition(async () => {
      const result = await adjustHoursAction(student.email, student.name, signedHours, note);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${signedHours >= 0 ? "+" : ""}${signedHours}h for ${student.name}`);
      setDelta(1);
      setNote("");
    });
  }

  return (
    <div className="border-b border-border last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40"
      >
        {open ? (
          <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground" />
        )}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{student.name}</span>
          <span className="block truncate font-mono text-[11px] text-muted-foreground">{student.email}</span>
        </span>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 font-mono text-xs tabular-nums ring-1 ring-inset",
            student.total > 0 ? "bg-foreground/[0.06] text-foreground ring-border" : "bg-[#fffbeb] text-[#b45309] ring-[#fde68a]",
          )}
        >
          {student.total}h
        </span>
      </button>

      {open && (
        <div className="flex flex-col gap-3 bg-muted/20 px-3 pb-3 pt-1">
          {student.entries.length === 0 ? (
            <p className="text-sm text-muted-foreground">No entries yet.</p>
          ) : (
            <div className="flex flex-col gap-1">
              {student.entries.map((e) => (
                <div
                  key={e.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-background px-3 py-1.5 text-sm ring-1 ring-border"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className={cn("shrink-0 font-mono font-medium tabular-nums", e.hours < 0 && "text-destructive")}>
                      {e.hours >= 0 ? "+" : ""}
                      {e.hours}h
                    </span>
                    <span className="truncate text-muted-foreground">
                      {SOURCE_LABEL[e.source] ?? e.source}
                      {e.opportunityTitle ? ` — ${e.opportunityTitle}` : ""}
                      {e.note ? ` — ${e.note}` : ""}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {format(new Date(e.createdAt), "MMM d, yyyy h:mm a")}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-lg ring-1 ring-border">
              <button
                type="button"
                aria-label="Fewer hours"
                onClick={() => setDelta((d) => Math.max(1, d - 1))}
                className="flex size-7 items-center justify-center rounded-l-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Minus className="size-3.5" />
              </button>
              <span className="w-10 text-center font-mono text-sm tabular-nums text-foreground">{delta}h</span>
              <button
                type="button"
                aria-label="More hours"
                onClick={() => setDelta((d) => Math.min(24, d + 1))}
                className="flex size-7 items-center justify-center rounded-r-lg text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <Plus className="size-3.5" />
              </button>
            </div>
            <Input
              placeholder="Why (shows in the log and to the student)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="h-8 w-72"
            />
            <Button size="sm" onClick={() => apply(delta)} disabled={pending}>
              {pending ? "Saving…" : `Add ${delta}h`}
            </Button>
            <Button size="sm" variant="outline" onClick={() => apply(-delta)} disabled={pending}>
              Take {delta}h back
            </Button>
            <Link
              href={`/admin/students/${encodeURIComponent(student.email)}`}
              className="ml-auto text-xs text-muted-foreground hover:text-foreground"
            >
              Full record →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
