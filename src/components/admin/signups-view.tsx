"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Opportunity, OpportunityWithCounts, ResolvedSignup } from "@/lib/types";
import { setAttendanceAction } from "@/app/admin/signups/actions";
import { RemoveSignupDialog } from "@/components/admin/remove-signup-dialog";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";
import { DEMO_OPPORTUNITIES, DEMO_SIGNUPS, useDemoMode } from "@/components/admin/admin-experience";

type RosterTab = "confirmed" | "waitlist";

export function SignupsView({
  opportunities,
  selectedOpportunity,
  roster,
}: {
  opportunities: OpportunityWithCounts[];
  selectedOpportunity: (Opportunity & { confirmedCount: number; waitlistCount: number }) | null;
  roster: ResolvedSignup[];
}) {
  const { enabled: demoMode } = useDemoMode();
  const router = useRouter();
  const [tab, setTab] = useState<RosterTab>("confirmed");
  const visibleOpportunities = demoMode ? DEMO_OPPORTUNITIES : opportunities;
  const visibleSelectedOpportunity = demoMode ? DEMO_OPPORTUNITIES[0] : selectedOpportunity;
  const visibleRoster = demoMode ? DEMO_SIGNUPS : roster;

  const csvRows = visibleRoster.map((s) => ({
    name: s.studentName,
    email: s.studentEmail,
    slot: s.slot,
    position: s.position,
    signedUpAt: s.createdAt,
    attended: s.attended === null ? "" : s.attended ? "yes" : "no",
  }));

  const confirmed = visibleRoster.filter((s) => s.slot === "confirmed");
  const waitlisted = visibleRoster.filter((s) => s.slot === "waitlist");
  // Picking a different opportunity can empty the waitlist under a Waitlist
  // tab that's already selected — fall back instead of stranding the advisor
  // on an empty tab.
  const activeTab: RosterTab = tab === "waitlist" && waitlisted.length === 0 ? "confirmed" : tab;
  const rows = activeTab === "confirmed" ? confirmed : waitlisted;

  const opportunityLabel = (o: Pick<Opportunity, "title" | "startsAt">) =>
    `${o.title} — ${format(new Date(o.startsAt), "MMM d")}`;
  const selectedLabel = visibleSelectedOpportunity ? opportunityLabel(visibleSelectedOpportunity) : "";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-64 max-w-full sm:max-w-md">
          <Select
            value={visibleSelectedOpportunity?.id ?? ""}
            onValueChange={(id) => { if (!demoMode) router.push(`/admin/signups?opportunityId=${id}`); }}
          >
            <SelectTrigger
              className="w-full"
              title={selectedLabel || undefined}
            >
              <SelectValue placeholder="Choose an opportunity">
                {visibleSelectedOpportunity ? selectedLabel : "Choose an opportunity"}
              </SelectValue>
            </SelectTrigger>
            {/* select.tsx's ItemText is flex-1 + shrink-0 (a native <select>'s
                option text never wraps or clips), which is exactly wrong for
                labels built from a title + date — cap the popup width and
                force that text node to actually shrink+ellipsize instead of
                spilling past the popup edge. title= keeps the full label
                reachable on hover, same as the trigger above. */}
            <SelectContent className="max-w-sm">
              {visibleOpportunities.map((o) => (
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
          filename={`asb-signups-${visibleSelectedOpportunity?.id ?? "none"}-${todayStamp()}.csv`}
        />
      </div>

      <div key={visibleSelectedOpportunity?.id ?? "none"} className="t-signups-swap flex flex-col gap-4">
        {visibleSelectedOpportunity && (
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span>
              {visibleSelectedOpportunity.confirmedCount}/{visibleSelectedOpportunity.capacity} confirmed
            </span>
            {visibleSelectedOpportunity.waitlistCount > 0 && (
              <span>· {visibleSelectedOpportunity.waitlistCount} waitlisted</span>
            )}
            <span>· {visibleSelectedOpportunity.location}</span>
          </div>
        )}

        {visibleSelectedOpportunity && (
          <RosterTabs
            active={activeTab}
            onChange={setTab}
            confirmedCount={confirmed.length}
            waitlistCount={waitlisted.length}
          />
        )}

        <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
          <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              {activeTab === "waitlist" && <TableHead>Position</TableHead>}
              <TableHead>Signed up</TableHead>
              <TableHead>Attended</TableHead>
              <TableHead className="w-24"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={activeTab === "waitlist" ? 6 : 5}
                  className="py-8 text-center text-muted-foreground"
                >
                  {!visibleSelectedOpportunity
                    ? "Choose an opportunity above."
                    : activeTab === "waitlist"
                      ? "Nobody is waiting for a spot."
                      : "No signups yet."}
                </TableCell>
              </TableRow>
            )}
            {rows.map((s) => (
              <SignupRow
                key={s.id}
                signup={s}
                hoursValue={visibleSelectedOpportunity?.hoursValue ?? 0}
                showPosition={activeTab === "waitlist"}
                demoMode={demoMode}
              />
            ))}
          </TableBody>
          </Table>
        </div>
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

function SignupRow({
  signup,
  hoursValue,
  showPosition,
  demoMode,
}: {
  signup: ResolvedSignup;
  hoursValue: number;
  showPosition: boolean;
  demoMode: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [attendanceUpdated, setAttendanceUpdated] = useState(false);
  const [confirmingAttendance, setConfirmingAttendance] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const isWaitlisted = signup.slot === "waitlist";

  function toggleAttendance(checked: boolean) {
    setFeedback(checked ? `Saving attendance and awarding ${hoursValue} hours…` : "Saving attendance…");
    startTransition(async () => {
      try {
        const result = await setAttendanceAction(signup.id, checked);
        if (!result.ok) {
          setFeedback(result.error);
          toast.error(result.error);
          return;
        }
        setAttendanceUpdated(true);
        window.setTimeout(() => setAttendanceUpdated(false), 500);
        const message = checked
          ? `${signup.studentName} attended — +${hoursValue}h awarded.`
          : `${signup.studentName} marked not attended.`;
        setFeedback(message);
        toast.success(message);
      } catch {
        const message = "Couldn't update attendance. Try again.";
        setFeedback(message);
        toast.error(message);
      }
    });
  }

  function requestAttendance(checked: boolean) {
    if (checked) {
      setConfirmingAttendance(true);
      setFeedback(`Confirm attendance to award ${hoursValue} hours.`);
      return;
    }
    toggleAttendance(false);
  }

  return (
    <TableRow className={cn("t-m37-attendance transition-colors duration-150", pending && "t-status-pending opacity-60", attendanceUpdated && "t-status-success bg-emerald-500/10")}>
      <TableCell className="font-medium">{signup.studentName}</TableCell>
      <TableCell className="text-muted-foreground">{signup.studentEmail}</TableCell>
      {showPosition && (
        <TableCell>
          <Badge variant="secondary">#{signup.position}</Badge>
        </TableCell>
      )}
      <TableCell className="text-muted-foreground">
        {format(new Date(signup.createdAt), "MMM d, h:mm a")}
      </TableCell>
      <TableCell>
        <Checkbox
          checked={!!signup.attended}
          onCheckedChange={(checked) => { if (!demoMode) requestAttendance(checked === true); }}
          // A waitlisted student never worked the shift, so awarding hours is
          // always a mistake — but leave an already-ticked box clickable so a
          // past mistake can still be undone.
          disabled={demoMode || pending || (isWaitlisted && !signup.attended)}
          title={
            isWaitlisted && !signup.attended
              ? "Waitlisted — move them into a confirmed spot before marking attendance"
              : undefined
          }
          className="size-5"
        />
        {confirmingAttendance ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-foreground">Mark attended and award {hoursValue}h?</span>
            <Button size="xs" onClick={() => { setConfirmingAttendance(false); toggleAttendance(true); }} disabled={pending}>Confirm</Button>
            <Button size="xs" variant="outline" onClick={() => { setConfirmingAttendance(false); setFeedback(null); }} disabled={pending}>Cancel</Button>
          </div>
        ) : null}
        <p className={cn("mt-1 text-xs", feedback?.includes("Couldn't") || feedback?.includes("Try again") ? "text-destructive" : "text-muted-foreground")} role="status" aria-live="polite">
          {feedback}
        </p>
      </TableCell>
      <TableCell>
        {demoMode ? (
          <span className="text-xs text-muted-foreground">Demo record</span>
        ) : (
          <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
        )}
      </TableCell>
    </TableRow>
  );
}
