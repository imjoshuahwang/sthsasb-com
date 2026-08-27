"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { CheckIcon, XIcon } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { OpportunityWithCounts, ResolvedSignup } from "@/lib/types";
import { setAttendanceAction, markAllAttendedAction } from "@/app/admin/signups/actions";
import { RemoveSignupDialog } from "@/components/admin/remove-signup-dialog";
import { SignupsAddWalkinDialog } from "@/components/admin/signups-add-walkin-dialog";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { cn } from "@/lib/utils";

// The picker only ever auto-defaults into "open"/"closed" events (see
// app/admin/signups/page.tsx), but every status is still pickable by hand —
// grouped so drafts/archived don't get lost among real events.
const LIVE_STATUSES = new Set(["open", "closed"]);
const STATUS_LABEL: Record<string, string> = {
  draft: "draft",
  scheduled: "scheduled",
  archived: "archived",
};

export function SignupsView({
  opportunities,
  selectedOpportunity,
  roster,
}: {
  opportunities: OpportunityWithCounts[];
  selectedOpportunity: OpportunityWithCounts | null;
  roster: ResolvedSignup[];
}) {
  const router = useRouter();
  const [markAllPending, startMarkAllTransition] = useTransition();
  const ended = selectedOpportunity ? new Date(selectedOpportunity.endsAt) < new Date() : false;

  const liveOpportunities = opportunities.filter((o) => LIVE_STATUSES.has(o.status));
  const otherOpportunities = opportunities.filter((o) => !LIVE_STATUSES.has(o.status));

  const confirmedRoster = roster.filter((s) => s.slot === "confirmed");
  const waitlistRoster = roster.filter((s) => s.slot === "waitlist");
  const markedCount = confirmedRoster.filter((s) => s.attended !== null).length;
  const atCapacity = !!selectedOpportunity && selectedOpportunity.confirmedCount >= selectedOpportunity.capacity;

  const csvRows = roster.map((s) => ({
    name: s.studentName,
    email: s.studentEmail,
    slot: s.slot,
    position: s.position,
    signedUpAt: s.createdAt,
    attended: s.attended === null ? "not marked" : s.attended ? "yes" : "no",
  }));

  function handleMarkAll() {
    if (!selectedOpportunity) return;
    startMarkAllTransition(async () => {
      const result = await markAllAttendedAction(selectedOpportunity.id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const { markedCount: newlyMarked, hoursAwarded } = result.data;
      if (newlyMarked === 0) {
        toast.info("Everyone confirmed is already marked attended.");
      } else {
        toast.success(
          `Marked ${newlyMarked} student${newlyMarked === 1 ? "" : "s"} attended — ${hoursAwarded}h awarded`,
        );
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-64">
          <Select
            value={selectedOpportunity?.id ?? ""}
            onValueChange={(id) => router.push(`/admin/signups?opportunityId=${id}`)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose an event">
                {selectedOpportunity
                  ? `${selectedOpportunity.title} — ${format(new Date(selectedOpportunity.startsAt), "MMM d")}`
                  : "Choose an event"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectLabel>Live events</SelectLabel>
                {liveOpportunities.length === 0 && (
                  <p className="px-1.5 py-1 text-xs text-muted-foreground">None yet</p>
                )}
                {liveOpportunities.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.title} — {format(new Date(o.startsAt), "MMM d")}
                  </SelectItem>
                ))}
              </SelectGroup>
              {otherOpportunities.length > 0 && (
                <SelectGroup>
                  <SelectLabel>Drafts &amp; archived</SelectLabel>
                  {otherOpportunities.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      {o.title} — {format(new Date(o.startsAt), "MMM d")} ({STATUS_LABEL[o.status] ?? o.status})
                    </SelectItem>
                  ))}
                </SelectGroup>
              )}
            </SelectContent>
          </Select>
        </div>
        <ExportCsvButton
          rows={csvRows}
          filename={`asb-signups-${selectedOpportunity?.id ?? "none"}-${todayStamp()}.csv`}
        />
      </div>

      {selectedOpportunity && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span className="tabular-nums">
              {selectedOpportunity.confirmedCount}/{selectedOpportunity.capacity} confirmed
            </span>
            {selectedOpportunity.waitlistCount > 0 && (
              <span className="tabular-nums">· {selectedOpportunity.waitlistCount} waitlisted</span>
            )}
            <span>· {selectedOpportunity.location}</span>
            {confirmedRoster.length > 0 && (
              <span className="tabular-nums">
                · {markedCount} of {confirmedRoster.length} marked
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <SignupsAddWalkinDialog
              opportunityId={selectedOpportunity.id}
              opportunityTitle={selectedOpportunity.title}
              atCapacity={atCapacity}
            />
            <Button
              size="sm"
              onClick={handleMarkAll}
              disabled={markAllPending || confirmedRoster.length === 0}
            >
              {markAllPending ? "Marking…" : "Mark all attended"}
            </Button>
          </div>
        </div>
      )}

      {ended && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground">
          This event has ended — check off attendance below. Confirming
          attendance is what awards hours to a student.
        </div>
      )}

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Slot</TableHead>
              <TableHead>Signed up</TableHead>
              <TableHead>
                Attended
                <span className="ml-1 font-normal text-muted-foreground">
                  (awards {selectedOpportunity?.hoursValue ?? 0}h)
                </span>
              </TableHead>
              <TableHead className="w-24"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roster.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  {selectedOpportunity
                    ? "No one has signed up for this event yet. If someone shows up in person, use “Add a walk-in” above."
                    : "Choose an event above to see who signed up."}
                </TableCell>
              </TableRow>
            )}
            {confirmedRoster.map((s) => (
              <SignupRow key={s.id} signup={s} hoursValue={selectedOpportunity?.hoursValue ?? 0} />
            ))}
            {waitlistRoster.map((s) => (
              <WaitlistRow key={s.id} signup={s} />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function SignupRow({
  signup,
  hoursValue,
}: {
  signup: ResolvedSignup;
  hoursValue: number;
}) {
  const [pending, startTransition] = useTransition();

  function setAttendance(attended: boolean) {
    startTransition(async () => {
      const result = await setAttendanceAction(signup.id, attended, signup.opportunityId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        attended
          ? `${signup.studentName} attended — +${hoursValue}h awarded`
          : `${signup.studentName} marked absent`,
      );
    });
  }

  return (
    <TableRow className={cn(pending && "opacity-60")}>
      <TableCell className="font-medium">{signup.studentName}</TableCell>
      <TableCell className="text-muted-foreground">{signup.studentEmail}</TableCell>
      <TableCell>
        <Badge variant="default">Confirmed</Badge>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {format(new Date(signup.createdAt), "MMM d, h:mm a")}
      </TableCell>
      <TableCell>
        <AttendanceControl
          studentName={signup.studentName}
          attended={signup.attended}
          pending={pending}
          onSetAttendance={setAttendance}
        />
      </TableCell>
      <TableCell>
        <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
      </TableCell>
    </TableRow>
  );
}

/** Three real states — unmarked / attended / absent — shown as two labeled
 * toggle buttons plus an explicit "Not marked" badge when Pham hasn't
 * touched this row yet. A plain checkbox can only ever look "on" or "off",
 * which is exactly why unmarked and marked-absent used to be
 * indistinguishable. */
function AttendanceControl({
  studentName,
  attended,
  pending,
  onSetAttendance,
}: {
  studentName: string;
  attended: boolean | null;
  pending: boolean;
  onSetAttendance: (attended: boolean) => void;
}) {
  return (
    <div className={cn("inline-flex items-center gap-2", pending && "opacity-60")}>
      <div className="inline-flex overflow-hidden rounded-lg ring-1 ring-foreground/10">
        <Button
          type="button"
          size="sm"
          variant={attended === true ? "default" : "ghost"}
          aria-pressed={attended === true}
          aria-label={`Mark ${studentName} attended`}
          disabled={pending}
          onClick={() => onSetAttendance(true)}
          className="rounded-none border-r border-foreground/10 gap-1"
        >
          <CheckIcon className="size-3.5" />
          Attended
        </Button>
        <Button
          type="button"
          size="sm"
          variant={attended === false ? "destructive" : "ghost"}
          aria-pressed={attended === false}
          aria-label={`Mark ${studentName} absent`}
          disabled={pending}
          onClick={() => onSetAttendance(false)}
          className="rounded-none gap-1"
        >
          <XIcon className="size-3.5" />
          Absent
        </Button>
      </div>
      {attended === null && (
        <Badge variant="outline" className="text-muted-foreground">
          Not marked
        </Badge>
      )}
    </div>
  );
}

/** Waitlisted students never got a confirmed spot, so there's no attendance
 * control here at all — the data layer's setAttendance has no waitlist
 * guard, so the safest fix in our files is to never render one. Promote them
 * by removing a confirmed student, or add them as a walk-in if they actually
 * showed up. */
function WaitlistRow({ signup }: { signup: ResolvedSignup }) {
  return (
    <TableRow className="bg-muted/20">
      <TableCell className="font-medium">{signup.studentName}</TableCell>
      <TableCell className="text-muted-foreground">{signup.studentEmail}</TableCell>
      <TableCell>
        <Badge variant="secondary">Waitlist #{signup.position}</Badge>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {format(new Date(signup.createdAt), "MMM d, h:mm a")}
      </TableCell>
      <TableCell>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger className="text-sm text-muted-foreground underline decoration-dotted underline-offset-4">
              Can&apos;t mark — waitlisted
            </TooltipTrigger>
            <TooltipContent>
              Waitlisted students haven&apos;t been given a confirmed spot, so
              hours can&apos;t be awarded here. If they actually showed up,
              add them as a walk-in instead.
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </TableCell>
      <TableCell>
        <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
      </TableCell>
    </TableRow>
  );
}
