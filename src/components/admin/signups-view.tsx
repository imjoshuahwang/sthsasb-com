"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { schoolMonthDay } from "@/lib/school-format";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Opportunity, OpportunityWithCounts, ResolvedSignup } from "@/lib/types";
import { AttendanceRow } from "@/components/admin/attendance-row";
import { WalkInSearch } from "@/components/admin/walk-in-search";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/actions";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shell/empty-state";
import { setAttendanceManyAction } from "@/app/admin/signups/actions";

type RosterTab = "confirmed" | "waitlist";

export function SignupsView({
  opportunities,
  selectedOpportunity,
  roster: serverRoster,
}: {
  opportunities: OpportunityWithCounts[];
  selectedOpportunity: (Opportunity & { confirmedCount: number; waitlistCount: number }) | null;
  roster: ResolvedSignup[];
}) {
  const router = useRouter();
  const [tab, setTab] = useState<RosterTab>("confirmed");
  // Marks shown at once while the server action runs; cleared when it settles.
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  const roster = serverRoster.map((s) => (s.id in optimistic ? { ...s, attended: optimistic[s.id] } : s));

  async function apply(
    marks: { signupId: string; attended: boolean }[], message: string, undoMarks?: typeof marks,
  ) {
    if (marks.length === 0) return;
    setOptimistic((o) => ({ ...o, ...Object.fromEntries(marks.map((m) => [m.signupId, m.attended])) }));
    const result = await setAttendanceManyAction(marks).catch(
      (): ActionResult<{ applied: number; error?: string }> => ({ ok: false, error: "Something went wrong. Try again." }),
    );
    setOptimistic((o) => {
      const next = { ...o };
      for (const m of marks) delete next[m.signupId];
      return next;
    });
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const { applied, error } = result.data;
    const undo = (done: number) => ({
      duration: 8000,
      action: undoMarks && done > 0
        ? { label: "Undo", onClick: () => void apply(undoMarks.slice(0, done), "Undone.") }
        : undefined,
    });
    if (error) {
      toast.error(`Marked ${applied} of ${marks.length}. Couldn't mark the rest.`, undo(applied));
      return;
    }
    toast(message, undo(marks.length));
  }

  function mark(targets: ResolvedSignup[], next: boolean, message: string) {
    const changing = targets.filter((s) => !!s.attended !== next);
    void apply(
      changing.map((s) => ({ signupId: s.id, attended: next })),
      message,
      // A never-marked row comes back as "not attended"; null needs set_attendance_bulk (#146).
      changing.map((s) => ({ signupId: s.id, attended: !!s.attended })),
    );
  }

  const csvRows = roster.map((s) => ({
    name: s.studentName,
    email: s.studentEmail,
    slot: s.slot,
    position: s.position,
    signedUpAt: s.createdAt,
    attended: s.attended === null ? "" : s.attended ? "yes" : "no",
  }));

  const confirmed = roster.filter((s) => s.slot === "confirmed");
  const waitlisted = roster.filter((s) => s.slot === "waitlist");
  // Picking a different opportunity can empty the waitlist under a Waitlist
  // tab that's already selected — fall back instead of stranding the advisor
  // on an empty tab.
  const activeTab: RosterTab = tab === "waitlist" && waitlisted.length === 0 ? "confirmed" : tab;
  const hoursValue = selectedOpportunity?.hoursValue ?? 0;
  const attendedCount = confirmed.filter((s) => s.attended).length;
  const unmarked = confirmed.filter((s) => s.attended === null);
  const rows = activeTab === "confirmed" ? confirmed : waitlisted;

  const opportunityLabel = (o: Pick<Opportunity, "title" | "startsAt">) =>
    `${o.title} — ${schoolMonthDay(o.startsAt)}`;
  const selectedLabel = selectedOpportunity ? opportunityLabel(selectedOpportunity) : "";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-64 max-w-full sm:max-w-md">
          <Select
            value={selectedOpportunity?.id ?? ""}
            onValueChange={(id) => router.push(`/admin/signups?opportunityId=${id}`)}
          >
            <SelectTrigger
              className="w-full"
              title={selectedLabel || undefined}
            >
              <SelectValue placeholder="Choose an opportunity">
                {selectedOpportunity ? selectedLabel : "Choose an opportunity"}
              </SelectValue>
            </SelectTrigger>
            {/* select.tsx's ItemText is flex-1 + shrink-0 (a native <select>'s
                option text never wraps or clips), which is exactly wrong for
                labels built from a title + date — cap the popup width and
                force that text node to actually shrink+ellipsize instead of
                spilling past the popup edge. title= keeps the full label
                reachable on hover, same as the trigger above. */}
            <SelectContent className="max-w-sm">
              {opportunities.map((o) => (
                <SelectItem
                  key={o.id}
                  value={o.id}
                  title={opportunityLabel(o)}
                  // Base UI renders the item's label into a bare text node
                  // inside a `flex` div. `text-overflow: ellipsis` has no
                  // effect on a flex container, so `truncate` alone clipped
                  // long labels at a hard edge with no "…" — visually the
                  // same bug as the one being fixed. Forcing that div back to
                  // `block` (the child combinator out-specifies the library's
                  // own `flex` class, so no `!important` needed) is what
                  // actually produces the ellipsis.
                  className="max-w-full [&>div]:block [&>div]:min-w-0 [&>div]:flex-1 [&>div]:truncate"
                >
                  {opportunityLabel(o)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ExportCsvButton
          rows={csvRows}
          printHref={`/admin/print?view=signin&opportunityId=${selectedOpportunity?.id ?? ""}`}
          filename={`asb-signups-${selectedOpportunity?.id ?? "none"}-${todayStamp()}.csv`}
        />
      </div>

      <div key={selectedOpportunity?.id ?? "none"} className="t-signups-swap flex flex-col gap-4">
        {selectedOpportunity && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span>
              {selectedOpportunity.confirmedCount}/{selectedOpportunity.capacity} confirmed
            </span>
            {selectedOpportunity.waitlistCount > 0 && (
              <span>· {selectedOpportunity.waitlistCount} waitlisted</span>
            )}
            <span>· {selectedOpportunity.location}</span>
            <Link href={`/admin/checkin/${selectedOpportunity.id}`} className="font-medium text-foreground underline underline-offset-4 hover:no-underline">
              QR check-in
            </Link>
          </div>
        )}

        {selectedOpportunity && confirmed.length > 0 && (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium tabular-nums" role="status" data-testid="attendance-totals">
              {attendedCount}/{confirmed.length} attended · {attendedCount * hoursValue}h
            </p>
            <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
              <Button
                className="min-h-11 flex-1 sm:flex-none"
                disabled={confirmed.every((s) => s.attended)}
                onClick={() => mark(confirmed, true, `${confirmed.filter((s) => !s.attended).length} marked present.`)}
              >
                Mark all present
              </Button>
              <Button
                variant="outline"
                className="min-h-11 flex-1 sm:flex-none"
                disabled={unmarked.length === 0}
                onClick={() => mark(unmarked, false, `${unmarked.length} marked absent.`)}
              >
                Mark rest absent
              </Button>
            </div>
          </div>
        )}

        {selectedOpportunity && <WalkInSearch opportunityId={selectedOpportunity.id} hoursValue={hoursValue} />}

        {selectedOpportunity && (
          <RosterTabs
            active={activeTab}
            onChange={setTab}
            confirmedCount={confirmed.length}
            waitlistCount={waitlisted.length}
          />
        )}

        <ul className="divide-y divide-border overflow-hidden rounded-xl ring-1 ring-foreground/10">
          {rows.length === 0 && (
            <li>
              <EmptyState
                className="border-y-0"
                title={
                  !selectedOpportunity
                    ? "Choose an opportunity"
                    : activeTab === "waitlist"
                      ? "Nobody is waiting"
                      : "No signups yet"
                }
              />
            </li>
          )}
          {rows.map((s) => (
            <AttendanceRow
              key={s.id}
              signup={s}
              showPosition={activeTab === "waitlist"}
              pending={s.id in optimistic}
              onMark={(row, next) =>
                mark([row], next, next ? `${row.studentName} attended — +${hoursValue}h.` : `${row.studentName} marked not attended.`)
              }
            />
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Confirmed and waitlisted people used to share one table, one row apart, with
 * identical Attended checkboxes — one misclick awarded hours for a shift the
 * student never worked. Separate tabs make the two rosters impossible to mix up.
 */
function RosterTabs({
  active,
  onChange,
  confirmedCount,
  waitlistCount,
}: {
  active: RosterTab;
  onChange: (tab: RosterTab) => void;
  confirmedCount: number;
  waitlistCount: number;
}) {
  const tabs: { value: RosterTab; label: string; count: number }[] = [
    { value: "confirmed", label: "Confirmed", count: confirmedCount },
    { value: "waitlist", label: "Waitlist", count: waitlistCount },
  ];

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border">
      <nav className="relative -mb-px grid grid-cols-2 overflow-x-auto" aria-label="Roster">
        <span
          aria-hidden="true"
          className="t-roster-tab-indicator"
          style={{ transform: `translateX(${active === "confirmed" ? 0 : 100}%)` }}
        />
        {tabs.map((t) => {
          // An empty Waitlist tab stays visible so the advisor can see it is
          // empty, but there is nothing to switch to.
          const disabled = t.value === "waitlist" && t.count === 0;
          const selected = t.value === active;
          return (
            <button
              key={t.value}
              type="button"
              onClick={() => onChange(t.value)}
              disabled={disabled}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "relative z-[1] flex items-center justify-center gap-2 whitespace-nowrap px-3 py-2 text-sm font-medium transition-colors",
                selected
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground",
                disabled && "cursor-not-allowed opacity-50 hover:text-muted-foreground",
              )}
            >
              {t.label}
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-xs tabular-nums text-muted-foreground">
                {t.count}
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
