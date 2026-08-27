"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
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
import { EmptyState } from "@/components/shell/empty-state";
import { STICKY_HEAD, TableScroller } from "@/components/admin/table-shell";

export function SignupsView({
  opportunities,
  selectedOpportunity,
  roster,
}: {
  opportunities: OpportunityWithCounts[];
  selectedOpportunity: (Opportunity & { confirmedCount: number; waitlistCount: number }) | null;
  roster: ResolvedSignup[];
}) {
  const router = useRouter();
  const ended = selectedOpportunity ? new Date(selectedOpportunity.endsAt) < new Date() : false;

  const csvRows = roster.map((s) => ({
    name: s.studentName,
    email: s.studentEmail,
    slot: s.slot,
    position: s.position,
    signedUpAt: s.createdAt,
    attended: s.attended === null ? "" : s.attended ? "yes" : "no",
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-64">
          <Select
            value={selectedOpportunity?.id ?? ""}
            onValueChange={(id) => router.push(`/admin/signups?opportunityId=${id}`)}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Choose an opportunity">
                {selectedOpportunity
                  ? `${selectedOpportunity.title} — ${format(new Date(selectedOpportunity.startsAt), "MMM d")}`
                  : "Choose an opportunity"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {opportunities.map((o) => (
                <SelectItem key={o.id} value={o.id}>
                  {o.title} — {format(new Date(o.startsAt), "MMM d")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <ExportCsvButton
          rows={csvRows}
          filename={`asb-signups-${selectedOpportunity?.id ?? "none"}-${todayStamp()}.csv`}
        />
      </div>

      {selectedOpportunity && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <span>
            {selectedOpportunity.confirmedCount}/{selectedOpportunity.capacity} confirmed
          </span>
          {selectedOpportunity.waitlistCount > 0 && (
            <span>· {selectedOpportunity.waitlistCount} waitlisted</span>
          )}
          <span>· {selectedOpportunity.location}</span>
        </div>
      )}

      {ended && (
        <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2 text-sm text-foreground">
          This event has ended — check off attendance below. Confirming
          attendance is what awards hours to a student.
        </div>
      )}

      {selectedOpportunity && roster.length === 0 ? (
        <EmptyState title="No signups yet." hint="Students appear here once they claim a spot or join the waitlist." />
      ) : (
      <TableScroller>
        <table className={cn("w-full min-w-[760px] border-collapse text-sm", STICKY_HEAD)}>
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="px-3 py-2 text-left font-medium">Name</th>
              <th className="px-3 py-2 text-left font-medium">Email</th>
              <th className="px-3 py-2 text-left font-medium">Slot</th>
              <th className="px-3 py-2 text-left font-medium">Signed up</th>
              <th className="px-3 py-2 text-left font-medium">
                Attended
                <span className="ml-1 font-normal text-muted-foreground">
                  (awards {selectedOpportunity?.hoursValue ?? 0}h)
                </span>
              </th>
              <th className="w-24 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {!selectedOpportunity && roster.length === 0 && (
              <tr>
                <td colSpan={6} className="py-8 text-center text-muted-foreground">
                  {selectedOpportunity ? "No signups yet." : "Choose an opportunity above."}
                </td>
              </tr>
            )}
            {roster.map((s) => (
              <SignupRow key={s.id} signup={s} hoursValue={selectedOpportunity?.hoursValue ?? 0} />
            ))}
          </tbody>
        </table>
      </TableScroller>
      )}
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

  function toggleAttendance(checked: boolean) {
    startTransition(async () => {
      const result = await setAttendanceAction(signup.id, checked);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        checked
          ? `${signup.studentName} attended — +${hoursValue}h awarded`
          : `${signup.studentName} marked not attended`,
      );
    });
  }

  return (
    <tr className={cn("border-t border-border transition-colors hover:bg-muted/40", pending && "opacity-60")}>
      <td className="px-3 py-2 font-medium">{signup.studentName}</td>
      <td className="px-3 py-2 text-muted-foreground">{signup.studentEmail}</td>
      <td className="px-3 py-2">
        <Badge variant={signup.slot === "confirmed" ? "default" : "secondary"}>
          {signup.slot === "confirmed" ? "Confirmed" : `Waitlist #${signup.position}`}
        </Badge>
      </td>
      <td className="px-3 py-2 text-muted-foreground">
        {format(new Date(signup.createdAt), "MMM d, h:mm a")}
      </td>
      <td className="px-3 py-2">
        <Checkbox
          checked={!!signup.attended}
          onCheckedChange={(checked) => toggleAttendance(checked === true)}
          disabled={pending}
          className="size-5"
        />
      </td>
      <td className="px-3 py-2">
        <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
      </td>
    </tr>
  );
}
