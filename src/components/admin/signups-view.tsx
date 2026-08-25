"use client";

import { useTransition } from "react";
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
                  {selectedOpportunity ? "No signups yet." : "Choose an opportunity above."}
                </TableCell>
              </TableRow>
            )}
            {roster.map((s) => (
              <SignupRow key={s.id} signup={s} hoursValue={selectedOpportunity?.hoursValue ?? 0} />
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
    <TableRow className={cn(pending && "opacity-60")}>
      <TableCell className="font-medium">{signup.studentName}</TableCell>
      <TableCell className="text-muted-foreground">{signup.studentEmail}</TableCell>
      <TableCell>
        <Badge variant={signup.slot === "confirmed" ? "default" : "secondary"}>
          {signup.slot === "confirmed" ? "Confirmed" : `Waitlist #${signup.position}`}
        </Badge>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {format(new Date(signup.createdAt), "MMM d, h:mm a")}
      </TableCell>
      <TableCell>
        <Checkbox
          checked={!!signup.attended}
          onCheckedChange={(checked) => toggleAttendance(checked === true)}
          disabled={pending}
          className="size-5"
        />
      </TableCell>
      <TableCell>
        <RemoveSignupDialog signupId={signup.id} studentName={signup.studentName} />
      </TableCell>
    </TableRow>
  );
}
