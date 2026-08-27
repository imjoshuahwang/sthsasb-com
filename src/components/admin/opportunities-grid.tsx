"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { CopyIcon, EyeIcon, InfoIcon } from "lucide-react";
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
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, OpportunityWithCounts } from "@/lib/types";
import { duplicateOpportunityAction, updateOpportunityAction } from "@/app/admin/actions";
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import { NewOpportunityDialog } from "@/components/admin/new-opportunity-dialog";
import { EditOpportunityDialog } from "@/components/admin/edit-opportunity-dialog";
import { DeleteOpportunityDialog } from "@/components/admin/delete-opportunity-dialog";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";

// "scheduled" is excluded on purpose — nothing in the app ever publishes a
// scheduled opportunity (no code reads publishAt), so offering it is a dead
// promise. Old rows that are still "scheduled" are grandfathered back into
// their own row's options below so the select still shows a sane value.
const STATUS_OPTIONS: { value: Exclude<OpportunityStatus, "scheduled">; label: string }[] = [
  { value: "draft", label: "Draft" },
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
        <div>
          <h2 className="text-base font-medium text-foreground">
            Events
          </h2>
          <p className="text-sm text-muted-foreground">
            {opportunities.length} total · click any cell to edit
          </p>
        </div>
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
              <TableHead className="w-6"></TableHead>
              <TableHead className="min-w-48">Title</TableHead>
              <TableHead className="min-w-40">Description</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Time</TableHead>
              <TableHead className="min-w-36">Location</TableHead>
              <TableHead>
                <span className="inline-flex items-center gap-1">
                  Capacity
                  <TooltipProvider>
                    <Tooltip>
                      <TooltipTrigger>
                        <InfoIcon className="size-3.5 text-muted-foreground" />
                      </TooltipTrigger>
                      <TooltipContent>
                        Lowering capacity instantly re-derives who&apos;s
                        confirmed vs. waitlisted — the waitlist auto-promotes
                        by design.
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </span>
              </TableHead>
              <TableHead>Hours</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Confirmed</TableHead>
              <TableHead>Waitlist</TableHead>
              <TableHead className="whitespace-nowrap">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {opportunities.length === 0 && (
              <TableRow>
                <TableCell colSpan={12} className="py-8 text-center text-muted-foreground">
                  No opportunities yet. Create one to get started.
                </TableCell>
              </TableRow>
            )}
            {opportunities.map((o) => (
              <OpportunityRow key={o.id} opportunity={o} />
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
      Pick<OpportunityWithCounts, "title" | "location" | "capacity" | "hoursValue" | "status" | "color">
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

  const statusOptions =
    opportunity.status === "scheduled"
      ? [{ value: "scheduled" as const, label: "Scheduled (legacy)" }, ...STATUS_OPTIONS]
      : STATUS_OPTIONS;

  const canPreview = opportunity.status === "open" || opportunity.status === "closed";

  return (
    <TableRow className={cn(pending && "opacity-60")}>
      <TableCell>
        <span
          className="block size-2.5 rounded-full"
          style={{ backgroundColor: opportunity.color }}
          aria-hidden
        />
      </TableCell>
      <TableCell>
        <Input
          key={opportunity.title}
          defaultValue={opportunity.title}
          className="h-7 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== opportunity.title) commit({ title: v });
            else if (!v) {
              e.target.value = opportunity.title;
              toast.error("Title can't be blank.");
            }
          }}
        />
      </TableCell>
      <TableCell className="max-w-40">
        {opportunity.description ? (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger className="block max-w-40 truncate text-left text-muted-foreground">
                {opportunity.description}
              </TooltipTrigger>
              <TooltipContent className="max-w-xs whitespace-pre-wrap">
                {opportunity.description}
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        ) : (
          <span className="text-muted-foreground/50">—</span>
        )}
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
          key={opportunity.location}
          defaultValue={opportunity.location}
          className="h-7 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== opportunity.location) commit({ location: v });
            else if (!v) {
              e.target.value = opportunity.location;
              toast.error("Location can't be blank.");
            }
          }}
        />
      </TableCell>
      <TableCell>
        <Input
          key={opportunity.capacity}
          type="number"
          min={1}
          defaultValue={opportunity.capacity}
          className="h-7 w-16 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background"
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 1 && v !== opportunity.capacity) {
              commit({ capacity: v }, { announce: `Capacity set to ${v}` });
            } else if (!Number.isFinite(v) || v < 1) {
              e.target.value = String(opportunity.capacity);
              toast.error("Capacity must be at least 1.");
            }
          }}
        />
      </TableCell>
      <TableCell>
        <Input
          key={opportunity.hoursValue}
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
          key={opportunity.status}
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
            {statusOptions.map((s) => (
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
          <EditOpportunityDialog opportunity={opportunity} />
          <PreviewLink opportunityId={opportunity.id} canPreview={canPreview} />
          <DuplicateButton opportunityId={opportunity.id} title={opportunity.title} />
          <DeleteOpportunityDialog opportunityId={opportunity.id} title={opportunity.title} />
        </div>
      </TableCell>
    </TableRow>
  );
}

function PreviewLink({ opportunityId, canPreview }: { opportunityId: string; canPreview: boolean }) {
  if (!canPreview) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger className="flex size-7 items-center justify-center rounded-md text-muted-foreground/40">
            <EyeIcon className="size-4" />
          </TooltipTrigger>
          <TooltipContent>
            Drafts can&apos;t be previewed yet — set status to Open first.
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      nativeButton={false}
      render={<Link href={`/o/${opportunityId}`} target="_blank" rel="noopener noreferrer" />}
    >
      <EyeIcon />
      <span className="sr-only">Preview as student</span>
    </Button>
  );
}

function DuplicateButton({ opportunityId, title }: { opportunityId: string; title: string }) {
  const [pending, startTransition] = useTransition();

  function duplicate() {
    startTransition(async () => {
      const result = await duplicateOpportunityAction(opportunityId);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(
        `Duplicated as a draft for ${format(new Date(result.data.startsAt), "MMM d")} — edit it to publish`,
      );
    });
  }

  return (
    <Button variant="ghost" size="icon-sm" disabled={pending} onClick={duplicate}>
      <CopyIcon />
      <span className="sr-only">Duplicate {title}</span>
    </Button>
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
        <div className="flex gap-1.5">
          {OPPORTUNITY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
              className={cn(
                "size-6 rounded-full ring-offset-2 ring-offset-popover transition-shadow",
                value === c ? "ring-2 ring-foreground" : "hover:ring-2 hover:ring-border",
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
