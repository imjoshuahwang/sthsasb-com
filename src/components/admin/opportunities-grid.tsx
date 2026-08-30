"use client";

import { useState, useTransition, type ReactNode } from "react";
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

/** Editable cells share this look; only the card layout wants visible borders. */
const CELL_INPUT = "h-7 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background";

type Patch = Partial<
  Pick<
    OpportunityWithCounts,
    "title" | "location" | "category" | "capacity" | "hoursValue" | "status" | "color"
  >
>;
type Commit = (patch: Patch, opts?: { announce?: string }) => void;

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-medium text-foreground">Opportunities</h2>
        <div className="flex flex-wrap items-center gap-2">
          <ExportCsvButton
            rows={csvRows}
            filename={`asb-opportunities-${todayStamp()}.csv`}
          />
          <NewOpportunityDialog />
        </div>
      </div>

      {/* Twelve columns needed ~1335px inside a container that is never wider
          than 1052px, so Status, the counts and Delete were clipped away with
          no way to reach them. Nine columns now (date+time and
          confirmed+waitlist are stacked pairs) fit the ~1008px the shell gives
          at 1280; narrower than that, the same controls render as cards. */}
      <div className="hidden overflow-hidden rounded-xl ring-1 ring-foreground/10 xl:block">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="min-w-56">Title</TableHead>
              <TableHead>When</TableHead>
              <TableHead className="min-w-40">Location</TableHead>
              <TableHead className="w-32">Category</TableHead>
              <TableHead>Capacity</TableHead>
              <TableHead>Hours</TableHead>
              <TableHead className="w-28">Status</TableHead>
              <TableHead>Signups</TableHead>
              <TableHead className="w-16"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {opportunities.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-8 text-center text-muted-foreground">
                  No opportunities yet.
                </TableCell>
              </TableRow>
            )}
            {opportunities.map((o) => (
              <OpportunityRow key={rowKey(o)} opportunity={o} />
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex flex-col gap-3 xl:hidden">
        {opportunities.length === 0 ? (
          <p className="rounded-xl py-8 text-center text-muted-foreground ring-1 ring-foreground/10">
            No opportunities yet.
          </p>
        ) : (
          opportunities.map((o) => <OpportunityCard key={rowKey(o)} opportunity={o} />)
        )}
      </div>
    </div>
  );
}

// Remount the row when any edited field changes so uncontrolled inputs and
// Selects pick up the server's value.
const rowKey = (o: OpportunityWithCounts) =>
  `${o.id}:${o.title}:${o.location}:${o.category}:${o.capacity}:${o.hoursValue}:${o.status}:${o.color}`;

function useCommit(opportunity: OpportunityWithCounts) {
  const [pending, startTransition] = useTransition();

  const commit: Commit = (patch, opts) => {
    startTransition(async () => {
      const result = await updateOpportunityAction(opportunity.id, patch);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (opts?.announce) toast.success(opts.announce);
    });
  };

  return { pending, commit };
}

function OpportunityRow({ opportunity }: { opportunity: OpportunityWithCounts }) {
  const { pending, commit } = useCommit(opportunity);

  return (
    <TableRow className={cn(pending && "opacity-60")}>
      <TableCell>
        <TitleField opportunity={opportunity} commit={commit} className={cn(CELL_INPUT, "truncate")} />
      </TableCell>
      <TableCell className="text-muted-foreground">
        <span className="block">{format(new Date(opportunity.startsAt), "MMM d, yyyy")}</span>
        <span className="block text-xs">
          {format(new Date(opportunity.startsAt), "h:mm a")}–
          {format(new Date(opportunity.endsAt), "h:mm a")}
        </span>
      </TableCell>
      <TableCell>
        <LocationField opportunity={opportunity} commit={commit} className={cn(CELL_INPUT, "truncate")} />
      </TableCell>
      <TableCell>
        <CategoryField opportunity={opportunity} commit={commit} className="h-7 w-32" />
      </TableCell>
      <TableCell>
        <CapacityField opportunity={opportunity} commit={commit} className={cn(CELL_INPUT, "w-16")} />
      </TableCell>
      <TableCell>
        <HoursField opportunity={opportunity} commit={commit} className={cn(CELL_INPUT, "w-16")} />
      </TableCell>
      <TableCell>
        <StatusField opportunity={opportunity} commit={commit} className="h-7 w-28" />
      </TableCell>
      <TableCell className="text-muted-foreground">
        <span className="block">
          {opportunity.confirmedCount}/{opportunity.capacity}
        </span>
        <span className="block text-xs">
          {opportunity.waitlistCount > 0 ? `+${opportunity.waitlistCount} waiting` : "no waitlist"}
        </span>
      </TableCell>
      <TableCell>
        <RowActions opportunity={opportunity} commit={commit} />
      </TableCell>
    </TableRow>
  );
}

/** Same controls as a table row, stacked, for widths a nine-column table can't serve. */
function OpportunityCard({ opportunity }: { opportunity: OpportunityWithCounts }) {
  const { pending, commit } = useCommit(opportunity);

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl p-3 ring-1 ring-foreground/10",
        pending && "opacity-60",
      )}
    >
      <div className="flex items-center gap-2">
        <TitleField
          opportunity={opportunity}
          commit={commit}
          className="h-8 min-w-0 flex-1 px-2"
        />
        <RowActions opportunity={opportunity} commit={commit} />
      </div>
      <p className="text-sm text-muted-foreground">
        {format(new Date(opportunity.startsAt), "MMM d, yyyy")} ·{" "}
        {format(new Date(opportunity.startsAt), "h:mm a")}–
        {format(new Date(opportunity.endsAt), "h:mm a")}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Location" className="col-span-2">
          <LocationField opportunity={opportunity} commit={commit} className="h-8 w-full px-2" />
        </Field>
        <Field label="Category">
          <CategoryField opportunity={opportunity} commit={commit} className="h-8 w-full" />
        </Field>
        <Field label="Status">
          <StatusField opportunity={opportunity} commit={commit} className="h-8 w-full" />
        </Field>
        <Field label="Capacity">
          <CapacityField opportunity={opportunity} commit={commit} className="h-8 w-full px-2" />
        </Field>
        <Field label="Hours">
          <HoursField opportunity={opportunity} commit={commit} className="h-8 w-full px-2" />
        </Field>
        <Field label="Signups" className="col-span-2">
          <p className="text-sm text-muted-foreground">
            {opportunity.confirmedCount}/{opportunity.capacity} confirmed
            {opportunity.waitlistCount > 0 && ` · ${opportunity.waitlistCount} waiting`}
          </p>
        </Field>
      </div>
    </div>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

type FieldProps = {
  opportunity: OpportunityWithCounts;
  commit: Commit;
  className?: string;
};

function TitleField({ opportunity, commit, className }: FieldProps) {
  return (
    <Input
      defaultValue={opportunity.title}
      title={opportunity.title}
      aria-label="Title"
      className={className}
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (v && v !== opportunity.title) commit({ title: v });
        else if (!v) e.target.value = opportunity.title;
      }}
    />
  );
}

function LocationField({ opportunity, commit, className }: FieldProps) {
  return (
    <Input
      defaultValue={opportunity.location}
      title={opportunity.location}
      aria-label="Location"
      className={className}
      onBlur={(e) => {
        const v = e.target.value.trim();
        if (v && v !== opportunity.location) commit({ location: v });
        else if (!v) e.target.value = opportunity.location;
      }}
    />
  );
}

function CategoryField({ opportunity, commit, className }: FieldProps) {
  return (
    <Select
      value={opportunity.category || UNCATEGORISED}
      onValueChange={(v) => commit({ category: v === UNCATEGORISED ? "" : ((v as string) ?? "") })}
    >
      <SelectTrigger size="sm" className={className} aria-label="Category">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={UNCATEGORISED}>{UNCATEGORISED}</SelectItem>
        {CATEGORIES.map((c) => (
          <SelectItem key={c} value={c}>{c}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function CapacityField({ opportunity, commit, className }: FieldProps) {
  return (
    <Input
      type="number"
      min={0}
      defaultValue={opportunity.capacity}
      aria-label="Capacity"
      className={className}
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
  );
}

function HoursField({ opportunity, commit, className }: FieldProps) {
  return (
    <Input
      type="number"
      min={0}
      step={0.5}
      defaultValue={opportunity.hoursValue}
      aria-label="Hours"
      className={className}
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
  );
}

function StatusField({ opportunity, commit, className }: FieldProps) {
  return (
    <Select
      defaultValue={opportunity.status}
      onValueChange={(v) =>
        commit({ status: v as OpportunityStatus }, { announce: `Status set to ${v}` })
      }
    >
      <SelectTrigger size="sm" className={className} aria-label="Status">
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
  );
}

function RowActions({ opportunity, commit }: { opportunity: OpportunityWithCounts; commit: Commit }) {
  return (
    <div className="flex shrink-0 items-center gap-1">
      <ColorPicker
        value={opportunity.color}
        onChange={(c) => commit({ color: c }, { announce: "Color updated" })}
      />
      <DeleteOpportunityDialog opportunityId={opportunity.id} title={opportunity.title} />
    </div>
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
