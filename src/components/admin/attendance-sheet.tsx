"use client";

import { useTransition, useState } from "react";
import { toast } from "sonner";
import { Check, X } from "lucide-react";
import { setAttendanceAction } from "@/app/admin/signups/actions";
import { cn } from "@/lib/utils";

export interface AttendanceStudent {
  signupId: string;
  name: string;
  email: string;
  slot: "confirmed" | "waitlist";
  position: number;
  attended: boolean | null;
}

export interface AttendanceEvent {
  id: string;
  title: string;
  location: string;
  color: string;
  whenLabel: string;
  dateLabel: string;
  hoursValue: number;
  students: AttendanceStudent[];
}

/**
 * One event's roster with a Here / No-show pair per student.
 *
 * Two explicit buttons rather than one checkbox, because "unchecked" is
 * genuinely ambiguous — it could mean absent or it could mean nobody has
 * looked yet, and those have opposite consequences for a student's hours. The
 * three states are visibly different and the pending one is called out.
 */
export function AttendanceSheet({ event, overdue = false }: { event: AttendanceEvent; overdue?: boolean }) {
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);

  const unchecked = event.students.filter((s) => s.attended === null).length;
  const present = event.students.filter((s) => s.attended === true).length;

  function mark(signupId: string, attended: boolean) {
    setBusyId(signupId);
    startTransition(async () => {
      const res = await setAttendanceAction(signupId, attended);
      setBusyId(null);
      if (!res.ok) toast.error(res.error);
    });
  }

  function markAllPresent() {
    const targets = event.students.filter((s) => s.attended === null && s.slot === "confirmed");
    if (targets.length === 0) return;
    startTransition(async () => {
      for (const s of targets) {
        const res = await setAttendanceAction(s.signupId, true);
        if (!res.ok) { toast.error(res.error); return; }
      }
      toast.success(`${targets.length} student${targets.length === 1 ? "" : "s"} credited ${event.hoursValue}h each.`);
    });
  }

  return (
    <div className={cn("overflow-hidden rounded-xl bg-card ring-1", overdue ? "ring-[#fde68a]" : "ring-border")}>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: event.color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium tracking-tight text-foreground">{event.title}</p>
          <p className="truncate text-xs text-muted-foreground">
            {overdue ? `${event.dateLabel} · ` : ""}{event.whenLabel} · {event.location} · {event.hoursValue}h each
          </p>
        </div>
        <span className="shrink-0 font-mono text-xs text-muted-foreground">
          {present}/{event.students.filter((s) => s.slot === "confirmed").length} present
        </span>
        {unchecked > 0 && (
          <button
            type="button"
            onClick={markAllPresent}
            disabled={pending}
            className="shrink-0 rounded-lg bg-foreground px-2.5 py-1.5 text-xs font-medium text-background transition-opacity disabled:opacity-50"
          >
            Everyone showed
          </button>
        )}
      </div>

      <ul>
        {event.students.map((s) => {
          const busy = busyId === s.signupId && pending;
          return (
            <li
              key={s.signupId}
              className={cn(
                "flex items-center gap-3 border-b border-border px-4 py-2 last:border-b-0",
                busy && "opacity-50",
                s.attended === null && "bg-[#fffbeb]/40",
              )}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-foreground">
                  {s.name}
                  {s.slot === "waitlist" && (
                    <span className="ml-1.5 text-xs text-muted-foreground">waitlist #{s.position}</span>
                  )}
                </p>
                <p className="truncate font-mono text-[11px] text-muted-foreground">{s.email}</p>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => mark(s.signupId, true)}
                  aria-pressed={s.attended === true}
                  className={cn(
                    "flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
                    s.attended === true
                      ? "bg-[#f0fdf4] text-[#15803d] ring-1 ring-[#bbf7d0]"
                      : "text-muted-foreground ring-1 ring-border hover:bg-muted",
                  )}
                >
                  <Check className="size-3.5" /> Here
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => mark(s.signupId, false)}
                  aria-pressed={s.attended === false}
                  className={cn(
                    "flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-50",
                    s.attended === false
                      ? "bg-muted text-foreground ring-1 ring-border"
                      : "text-muted-foreground ring-1 ring-border hover:bg-muted",
                  )}
                >
                  <X className="size-3.5" /> No show
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
