"use client";

import { useState, useTransition } from "react";
import { format } from "date-fns";
import { CheckIcon } from "lucide-react";
import { toast } from "sonner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { CATEGORIES, type OpportunityStatus, type OpportunityWithCounts } from "@/lib/types";
import { updateOpportunityAction } from "@/app/admin/actions";
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import { NewOpportunityDialog } from "@/components/admin/new-opportunity-dialog";
import { DeleteOpportunityDialog } from "@/components/admin/delete-opportunity-dialog";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";

// A Select can't hold an empty-string value, so "no category" needs a token.
const UNCATEGORISED = "None";

const STATUS_OPTIONS: { value: OpportunityStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "scheduled", label: "Scheduled" },
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
  { value: "archived", label: "Archived" },
];

const STATUS_BADGE_VARIANT: Record<OpportunityStatus, "default" | "secondary" | "outline"> = {
  open: "default",
  draft: "outline",
  scheduled: "secondary",
  closed: "secondary",
  archived: "outline",
};

export function OpportunitiesGrid({
  opportunities,
}: {
  opportunities: OpportunityWithCounts[];
}) {
  const csvRows = opportunities.map((o) => ({
    title: o.title,
    date: format(new Date(o.startsAt), "yyyy-MM-dd"),
    startsAt: o.startsAt,
    endsAt: o.endsAt,
    location: o.location,
    category: o.category,
    capacity: o.capacity,
    hoursValue: o.hoursValue,
    status: o.status,
    confirmed: o.confirmedCount,
    waitlist: o.waitlistCount,
    spotsLeft: o.spotsLeft,
  }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-medium text-foreground">Opportunities</h2>
        <div className="flex items-center gap-2">
          <ExportCsvButton
            rows={csvRows}
            filename={`asb-opportunities-${todayStamp()}.csv`}
          />
          <NewOpportunityDialog />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl ring-1 ring-foreground/10">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-8 text-center"></TableHead>
              <TableHead className="min-w-64">Title</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Time</TableHead>
              <TableHead className="min-w-36">Location</TableHead>
              <TableHead className="min-w-32">Category</TableHead>
              <TableHead>Capacity</TableHead>
              <TableHead>Hours</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Confirmed</TableHead>
              <TableHead>Waitlist</TableHead>
              <TableHead className="w-10"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {opportunities.length === 0 && (
              <TableRow>
                <TableCell colSpan={12} className="py-8 text-center text-muted-foreground">
                  No opportunities yet.
                </TableCell>
              </TableRow>
            )}
            {opportunities.map((o) => (
              <OpportunityRow
                key={`${o.id}:${o.title}:${o.location}:${o.category}:${o.capacity}:${o.hoursValue}:${o.status}:${o.color}`}
                opportunity={o}
              />
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

function OpportunityRow({ opportunity }: { opportunity: OpportunityWithCounts }) {
  const [pending, startTransition] = useTransition();

  function commit(
    patch: Partial<
      Pick<OpportunityWithCounts, "title" | "location" | "category" | "capacity" | "hoursValue" | "status" | "color">
    >,
    opts?: { announce?: string },
  ) {
    startTransition(async () => {
      const result = await updateOpportunityAction(opportunity.id, patch);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (opts?.announce) toast.success(opts.announce);
    });
  }

  return (
    <TableRow className={cn(pending && "opacity-60")}>
      <TableCell className="w-8">
        <span
          className="mx-auto block size-2.5 rounded-full"
          style={{ backgroundColor: opportunity.color }}
          aria-hidden
        />
      </TableCell>
      <TableCell>
        <Input
          defaultValue={opportunity.title}
          title={opportunity.title}
          className="h-7 min-w-56 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== opportunity.title) commit({ title: v });
            else if (!v) e.target.value = opportunity.title;
          }}
        />
      </TableCell>
      <TableCell className="text-muted-foreground">
        {format(new Date(opportunity.startsAt), "MMM d, yyyy")}
      </TableCell>
      <TableCell className="text-muted-foreground">
        {format(new Date(opportunity.startsAt), "h:mm a")}–
        {format(new Date(opportunity.endsAt), "h:mm a")}
      </TableCell>
      <TableCell>
        <Input
          defaultValue={opportunity.location}
          className="h-7 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== opportunity.location) commit({ location: v });
            else if (!v) e.target.value = opportunity.location;
          }}
        />
      </TableCell>
      <TableCell>
        <Select
          value={opportunity.category || UNCATEGORISED}
          onValueChange={(v) => commit({ category: v === UNCATEGORISED ? "" : ((v as string) ?? "") })}
        >
          <SelectTrigger size="sm" className="h-7 w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNCATEGORISED}>{UNCATEGORISED}</SelectItem>
            {CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell>
        <Input
          type="number"
          min={0}
          defaultValue={opportunity.capacity}
          className="h-7 w-16 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0 && v !== opportunity.capacity) {
              commit({ capacity: v }, { announce: `Capacity set to ${v}` });
            } else if (!Number.isFinite(v) || v < 0) {
              e.target.value = String(opportunity.capacity);
              toast.error("Capacity must be zero or more.");
            }
          }}
        />
      </TableCell>
      <TableCell>
        <Input
          type="number"
          min={0}
          step={0.5}
          defaultValue={opportunity.hoursValue}
          className="h-7 w-16 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0 && v !== opportunity.hoursValue) {
              commit({ hoursValue: v });
            } else if (!Number.isFinite(v) || v < 0) {
              e.target.value = String(opportunity.hoursValue);
              toast.error("Hours value must be zero or more.");
            }
          }}
        />
      </TableCell>
      <TableCell>
        <Select
          defaultValue={opportunity.status}
          onValueChange={(v) =>
            commit(
              { status: v as OpportunityStatus },
              { announce: `Status set to ${v}` },
            )
          }
        >
          <SelectTrigger size="sm" className="h-7 w-28">
            <SelectValue>
              <Badge variant={STATUS_BADGE_VARIANT[opportunity.status]} className="capitalize">
                {opportunity.status}
              </Badge>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((s) => (
              <SelectItem key={s.value} value={s.value}>
                {s.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </TableCell>
      <TableCell className="text-muted-foreground">
        {opportunity.confirmedCount}/{opportunity.capacity}
      </TableCell>
      <TableCell className="text-muted-foreground">
        {opportunity.waitlistCount > 0 ? opportunity.waitlistCount : "—"}
      </TableCell>
      <TableCell>
        <div className="flex items-center gap-1">
          <ColorPicker
            value={opportunity.color}
            onChange={(c) => commit({ color: c }, { announce: "Color updated" })}
          />
          <DeleteOpportunityDialog opportunityId={opportunity.id} title={opportunity.title} />
        </div>
      </TableCell>
    </TableRow>
  );
}

function ColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className="flex size-6 items-center justify-center rounded-md hover:bg-muted"
            aria-label="Change color"
          />
        }
      >
        <span className="size-3.5 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: value }} />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2">
        <div className="flex flex-wrap gap-2.5">
          {OPPORTUNITY_COLORS.map((c) => {
            const selected = value === c;
            return (
              <button
                key={c}
                type="button"
                aria-label={c}
                aria-pressed={selected}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition-shadow",
                  // See new-opportunity-dialog.tsx: ring-primary (not
                  // ring-foreground) stays legible against dark swatches too.
                  selected ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-border",
                )}
                style={{ backgroundColor: c }}
              >
                {selected && (
                  <CheckIcon className="size-3.5 text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.6)]" aria-hidden />
                )}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
