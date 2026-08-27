"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { InfoIcon } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ColorSwatches } from "@/components/admin/color-picker";
import { NewOpportunityDialog } from "@/components/admin/new-opportunity-dialog";
import { DeleteOpportunityDialog } from "@/components/admin/delete-opportunity-dialog";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { EmptyState } from "@/components/shell/empty-state";
import { PageHeader } from "@/components/shell/page-header";
import { todayStamp } from "@/components/admin/csv";
import { STATUS_LABEL } from "@/components/cards/opportunity-format";
import { updateOpportunityAction } from "@/app/admin/actions";
import { roundUpHours } from "@/lib/hours";
import { cn } from "@/lib/utils";
import type { OpportunityStatus, OpportunityWithCounts } from "@/lib/types";
import { STICKY_HEAD, TableScroller } from "@/components/admin/table-shell";

const STATUS_OPTIONS: OpportunityStatus[] = ["draft", "scheduled", "open", "closed", "archived"];

const STATUS_TONE: Record<OpportunityStatus, string> = {
  open: "bg-[#f0fdf4] text-[#15803d] ring-[#bbf7d0]",
  scheduled: "bg-[#eff6ff] text-[#1d4ed8] ring-[#bfdbfe]",
  draft: "bg-[#fffbeb] text-[#b45309] ring-[#fde68a]",
  closed: "bg-muted text-muted-foreground ring-border",
  archived: "bg-muted text-muted-foreground ring-border",
};

type View = "all" | "open" | "draft" | "scheduled" | "past";

const VIEWS: { id: View; label: string }[] = [
  { id: "open", label: "Open" },
  { id: "draft", label: "Drafts" },
  { id: "scheduled", label: "Scheduled" },
  { id: "past", label: "Past & closed" },
  { id: "all", label: "All" },
];

export function OpportunitiesGrid({ opportunities }: { opportunities: OpportunityWithCounts[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const initial = (VIEWS.some((v) => v.id === params.get("view")) ? params.get("view") : "open") as View;
  const [view, setView] = useState<View>(initial);

  const counts = useMemo(() => {
// eslint-disable-next-line react-hooks/purity -- clock read only decides "is this past yet"; a stale read costs a re-render, never a wrong write
    const now = Date.now();
    return {
      all: opportunities.length,
      open: opportunities.filter((o) => o.status === "open").length,
      draft: opportunities.filter((o) => o.status === "draft").length,
      scheduled: opportunities.filter((o) => o.status === "scheduled").length,
      past: opportunities.filter(
        (o) => o.status === "closed" || o.status === "archived" || new Date(o.endsAt).getTime() < now,
      ).length,
    } as Record<View, number>;
  }, [opportunities]);

  const shown = useMemo(() => {
// eslint-disable-next-line react-hooks/purity -- clock read only decides "is this past yet"; a stale read costs a re-render, never a wrong write
    const now = Date.now();
    return opportunities.filter((o) => {
      if (view === "all") return true;
      if (view === "past") return o.status === "closed" || o.status === "archived" || new Date(o.endsAt).getTime() < now;
      return o.status === view;
    });
  }, [opportunities, view]);

  const csvRows = shown.map((o) => ({
    title: o.title,
    date: format(new Date(o.startsAt), "yyyy-MM-dd"),
    startsAt: o.startsAt,
    endsAt: o.endsAt,
    location: o.location,
    capacity: o.capacity,
    hoursValue: roundUpHours(o.hoursValue),
    status: o.status,
    confirmed: o.confirmedCount,
    waitlist: o.waitlistCount,
    spotsLeft: o.spotsLeft,
  }));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Opportunities"
        subtitle={`${counts.open} open · ${counts.draft} in drafts · ${counts.scheduled} scheduled`}
        actions={
          <>
            <ExportCsvButton rows={csvRows} filename={`asb-opportunities-${todayStamp()}.csv`} />
            <NewOpportunityDialog />
          </>
        }
      />

      {/* Drafts get a real home. Before this they existed only as a status
          value in a dropdown, which meant "where's the thing I saved?" had no
          answer that wasn't "scroll and look". */}
      <div className="flex flex-wrap items-center gap-0.5 self-start rounded-lg bg-muted p-0.5">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => {
              setView(v.id);
              router.replace(v.id === "open" ? "/admin/opportunities" : `/admin/opportunities?view=${v.id}`, { scroll: false });
            }}
            className={cn(
              "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
              view === v.id ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {v.label}
            <span className="ml-1.5 font-mono tabular-nums opacity-60">{counts[v.id]}</span>
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <EmptyState
          title={view === "draft" ? "No drafts." : "Nothing here."}
          hint={
            view === "draft"
              ? "Anything you save as a draft lands here — invisible to students until you open it."
              : "Create an opportunity, or switch tabs."
          }
        />
      ) : (
        <TableScroller>
          <table className={cn("w-full min-w-[980px] border-collapse text-sm", STICKY_HEAD)}>
            <thead>
              <tr className="text-xs text-muted-foreground">
                <th className="w-8 px-3 py-2" />
                <th className="min-w-56 px-3 py-2 text-left font-medium">Title</th>
                <th className="w-28 px-3 py-2 text-left font-medium">Date</th>
                <th className="w-32 px-3 py-2 text-left font-medium">Time</th>
                <th className="min-w-36 px-3 py-2 text-left font-medium">Location</th>
                <th className="w-24 px-3 py-2 text-left font-medium">
                  <span className="inline-flex items-center gap-1">
                    Capacity
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger>
                          <InfoIcon className="size-3.5" />
                        </TooltipTrigger>
                        <TooltipContent>
                          Lowering capacity instantly re-derives who&apos;s confirmed vs. waitlisted —
                          the waitlist auto-promotes by design.
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </span>
                </th>
                <th className="w-20 px-3 py-2 text-left font-medium">Hours</th>
                <th className="w-32 px-3 py-2 text-left font-medium">Status</th>
                <th className="w-24 px-3 py-2 text-left font-medium">Filled</th>
                <th className="w-20 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {shown.map((o) => (
                <OpportunityRow
                  key={`${o.id}:${o.title}:${o.location}:${o.capacity}:${o.hoursValue}:${o.status}:${o.color}`}
                  opportunity={o}
                />
              ))}
            </tbody>
          </table>
        </TableScroller>
      )}
    </div>
  );
}

function OpportunityRow({ opportunity }: { opportunity: OpportunityWithCounts }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function commit(
    patch: Partial<Pick<OpportunityWithCounts, "title" | "location" | "capacity" | "hoursValue" | "status" | "color">>,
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

  // Inline fields carry their own affordance: transparent until you hover,
  // then they look like inputs. That's what the removed "click any cell to
  // edit" caption was standing in for — a caption is a worse solution to a
  // discoverability problem than making the thing look clickable.
  const inlineClass =
    "h-7 border-transparent bg-transparent px-1.5 hover:border-input focus-visible:bg-background";

  function openSignups(event: React.MouseEvent<HTMLTableRowElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("button, input, a, [role=combobox], [data-row-action]")) return;
    router.push(`/admin/signups?opportunityId=${opportunity.id}`);
  }

  return (
    <tr
      onClick={openSignups}
      className={cn("cursor-pointer border-t border-border transition-colors hover:bg-muted/40", pending && "opacity-60")}
    >
      <td className="px-3 py-1.5">
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="flex size-6 items-center justify-center rounded-md hover:bg-muted"
                aria-label={`Change colour for ${opportunity.title}`}
              />
            }
          >
            <span className="size-3 rounded-full ring-1 ring-inset ring-foreground/10" style={{ backgroundColor: opportunity.color }} />
          </PopoverTrigger>
          <PopoverContent className="w-auto p-2">
            <ColorSwatches value={opportunity.color} onChange={(c) => commit({ color: c }, { announce: "Colour updated" })} />
          </PopoverContent>
        </Popover>
      </td>
      <td className="px-3 py-1.5">
        <Input
          defaultValue={opportunity.title}
          className={inlineClass}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== opportunity.title) commit({ title: v });
            else if (!v) e.target.value = opportunity.title;
          }}
        />
      </td>
      <td className="px-3 py-1.5 text-muted-foreground">{format(new Date(opportunity.startsAt), "MMM d, yyyy")}</td>
      <td className="px-3 py-1.5 text-muted-foreground">
        {format(new Date(opportunity.startsAt), "h:mm a")}–{format(new Date(opportunity.endsAt), "h:mm a")}
      </td>
      <td className="px-3 py-1.5">
        <Input
          defaultValue={opportunity.location}
          className={inlineClass}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v && v !== opportunity.location) commit({ location: v });
            else if (!v) e.target.value = opportunity.location;
          }}
        />
      </td>
      <td className="px-3 py-1.5">
        <Input
          type="number"
          min={0}
          defaultValue={opportunity.capacity}
          className={cn(inlineClass, "w-16")}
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
      </td>
      <td className="px-3 py-1.5">
        <Input
          type="number"
          min={0}
          step={1}
          defaultValue={roundUpHours(opportunity.hoursValue)}
          className={cn(inlineClass, "w-14")}
          onBlur={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v) && v >= 0 && v !== opportunity.hoursValue) {
              commit({ hoursValue: v });
            } else if (!Number.isFinite(v) || v < 0) {
              e.target.value = String(roundUpHours(opportunity.hoursValue));
              toast.error("Hours value must be zero or more.");
            }
          }}
        />
      </td>
      <td className="px-3 py-1.5">
        <Select
          defaultValue={opportunity.status}
          onValueChange={(v) => commit({ status: v as OpportunityStatus }, { announce: `Status set to ${STATUS_LABEL[v as OpportunityStatus]}` })}
        >
          <SelectTrigger size="sm" className="h-7 w-28 border-transparent bg-transparent hover:border-input">
            <SelectValue>
              <span
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium leading-4 ring-1 ring-inset",
                  STATUS_TONE[opportunity.status],
                )}
              >
                {STATUS_LABEL[opportunity.status]}
              </span>
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {STATUS_OPTIONS.map((s) => (
              <SelectItem key={s} value={s}>
                {STATUS_LABEL[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </td>
      <td className="px-3 py-1.5 font-mono text-xs tabular-nums text-muted-foreground">
        <span>{opportunity.confirmedCount}/{opportunity.capacity}</span>
        {opportunity.waitlistCount > 0 && <span className="block text-[11px] text-muted-foreground">· {opportunity.waitlistCount} waiting</span>}
      </td>
      <td className="px-3 py-1.5" data-row-action onClick={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-end gap-1">
          <NewOpportunityDialog
            defaults={{
              title: opportunity.title,
              description: opportunity.description,
              location: opportunity.location,
              capacity: opportunity.capacity,
              hoursValue: opportunity.hoursValue,
              color: opportunity.color,
              status: opportunity.status === "scheduled" ? "open" : opportunity.status === "draft" ? "draft" : "open",
            }}
            trigger={<button type="button" className="rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-background hover:text-foreground">Duplicate</button>}
          />
          <Link href={`/admin/opportunities/${opportunity.id}/poster`} className="rounded px-1.5 py-1 text-xs text-muted-foreground hover:bg-background hover:text-foreground">Poster</Link>
          <DeleteOpportunityDialog opportunityId={opportunity.id} title={opportunity.title} />
        </div>
      </td>
    </tr>
  );
}
