"use client";

// One card per EVENT with its dated shifts underneath. A backfilled legacy event
// has exactly one shift, which is the common case, so a one-shift card has to
// read as a single thing, not a container with one lonely row in it.

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { format } from "date-fns";
import { CheckIcon, CopyIcon, PencilIcon, RepeatIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useAdminAction } from "@/lib/hooks/use-admin-action";
import type { EventPlan, OpportunityStatus, OpportunityWithCounts } from "@/lib/types";
import { updateOpportunityAction } from "@/app/admin/actions";
import { setEventColorAction } from "@/app/admin/calendar/actions";
import { OPPORTUNITY_COLORS } from "@/components/admin/opportunity-colors";
import { DeleteOpportunityDialog } from "@/components/admin/delete-opportunity-dialog";
import { statusChangeNeedsConfirm } from "./planner-guards";

// Every one of these is a click away, never on the critical path, so none of
// them is in the first paint's JavaScript.
const EditShiftDialog = dynamic(() => import("./edit-shift-dialog").then((m) => m.EditShiftDialog), { ssr: false });
const CopyEventDialog = dynamic(() => import("./copy-event-dialog").then((m) => m.CopyEventDialog), { ssr: false });
const DeleteEventDialog = dynamic(() => import("./delete-event-dialog").then((m) => m.DeleteEventDialog), { ssr: false });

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

export function EventCard({ plan }: { plan: EventPlan }) {
  const [copyOpen, setCopyOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const shifts = [...plan.shifts].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  const first = shifts[0] ?? null;
  const last = shifts[shifts.length - 1] ?? null;
  const repeating = plan.series.length > 0 || shifts.length > 1;
  const signupCount = shifts.reduce((n, s) => n + s.confirmedCount + s.waitlistCount, 0);

  const when =
    !first ? "No dates yet"
      : shifts.length === 1 ? format(new Date(first.startsAt), "EEE, MMM d, yyyy")
      : `${format(new Date(first.startsAt), "MMM d")} – ${format(new Date(last.startsAt), "MMM d, yyyy")}`;

  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs transition-[border-color,box-shadow] duration-150 hover:border-primary/40 hover:shadow-sm focus-within:border-primary/40 focus-within:shadow-sm">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-border px-3 py-2.5">
        <EventColorPicker plan={plan} />
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
          {plan.event.name}
        </h3>
        {plan.event.category ? (
          <Badge variant="outline" className="shrink-0">{plan.event.category}</Badge>
        ) : null}
        <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
          {repeating ? <RepeatIcon className="size-3.5" aria-hidden /> : null}
          {shifts.length} {shifts.length === 1 ? "shift" : "shifts"} · {when}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="icon-sm" variant="ghost" aria-label={`Copy ${plan.event.name}`} onClick={() => setCopyOpen(true)}>
            <CopyIcon />
          </Button>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={`Delete ${plan.event.name}`}
            className="text-muted-foreground hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
          >
            <Trash2Icon />
          </Button>
        </div>
      </header>

      {plan.event.welcomeMessage ? (
        <p className="border-b border-border px-3 py-2 text-xs text-muted-foreground">
          {plan.event.welcomeMessage}
        </p>
      ) : null}

      <ul className="flex flex-col divide-y divide-border">
        {shifts.map((shift) => (
          <ShiftRow key={shift.id} shift={shift} />
        ))}
      </ul>

      {copyOpen ? (
        <CopyEventDialog
          eventId={plan.event.id}
          eventName={plan.event.name}
          firstDate={first ? format(new Date(first.startsAt), "yyyy-MM-dd") : null}
          open={copyOpen}
          onOpenChange={setCopyOpen}
        />
      ) : null}
      {deleteOpen ? (
        <DeleteEventDialog
          eventId={plan.event.id}
          eventName={plan.event.name}
          shiftCount={shifts.length}
          signupCount={signupCount}
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
        />
      ) : null}
    </section>
  );
}

function ShiftRow({ shift }: { shift: OpportunityWithCounts }) {
  const [editOpen, setEditOpen] = useState(false);
  const [confirmTo, setConfirmTo] = useState<OpportunityStatus | null>(null);
  const { pending, run } = useAdminAction();
  const [statusUpdated, setStatusUpdated] = useState(false);
  const signups = shift.confirmedCount + shift.waitlistCount;
  const dayLabel = format(new Date(shift.startsAt), "MMM d");

  async function changeStatus(to: OpportunityStatus) {
    setConfirmTo(null);
    const result = await run(() => updateOpportunityAction(shift.id, { status: to }));
    if (result.ok) setStatusUpdated(true);
    else toast.error(result.error);
  }

  return (
    <li className={cn("group/shift flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5", pending && "opacity-60")}>
      <div className="min-w-0 flex-1 basis-40">
        <span className="block truncate text-sm text-foreground">
          {format(new Date(shift.startsAt), "EEE, MMM d, yyyy")}
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          {format(new Date(shift.startsAt), "h:mm a")}–{format(new Date(shift.endsAt), "h:mm a")} ·{" "}
          {shift.location}
        </span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Link
          href={`/admin/signups?opportunityId=${shift.id}`}
          className={cn(
            "text-xs tabular-nums hover:underline",
            shift.confirmedCount === 0 ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {shift.confirmedCount}/{shift.capacity}
          {shift.waitlistCount > 0 ? ` +${shift.waitlistCount}` : ""}
        </Link>
        <span className="text-xs text-muted-foreground">{shift.hoursValue}h</span>
        {shift.bonusHours > 0 ? (
          <Badge variant="secondary" className="shrink-0">+{shift.bonusHours}h bonus</Badge>
        ) : null}
      </div>

      <Select
        value={shift.status}
        onValueChange={(v) => {
          const to = v as OpportunityStatus;
          if (statusChangeNeedsConfirm(shift.status, to, signups)) setConfirmTo(to);
          else void changeStatus(to);
        }}
      >
        <SelectTrigger size="sm" className="h-7 w-28 shrink-0" aria-label={`Status for ${dayLabel}`}>
          <SelectValue>
            <Badge variant={STATUS_BADGE_VARIANT[shift.status]} className={cn("capitalize", statusUpdated && "t-status-success")}>
              {shift.status}
            </Badge>
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {STATUS_OPTIONS.map((s) => (
            <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex shrink-0 items-center gap-1 opacity-60 transition-opacity duration-150 group-hover/shift:opacity-100 group-focus-within/shift:opacity-100">
        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${dayLabel}`} onClick={() => setEditOpen(true)}>
          <PencilIcon />
        </Button>
        <DeleteOpportunityDialog
          opportunityId={shift.id}
          title={shift.title}
          confirmed={shift.confirmedCount}
          waitlist={shift.waitlistCount}
        />
      </div>

      {editOpen ? (
        <EditShiftDialog shift={shift} open={editOpen} onOpenChange={setEditOpen} />
      ) : null}

      <Dialog open={confirmTo !== null} onOpenChange={(o) => { if (!o) setConfirmTo(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Mark {dayLabel} as {confirmTo}?</DialogTitle>
            <DialogDescription>
              {signups} {signups === 1 ? "student is" : "students are"} signed up for this shift.
              Students can&apos;t sign up for a {confirmTo} shift.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmTo(null)}>Cancel</Button>
            <Button onClick={() => confirmTo && void changeStatus(confirmTo)}>Mark {confirmTo}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </li>
  );
}

/** Colour lives on the event AND on every shift; setEventColorAction writes
 *  both in one server call, so the card band and the event never disagree. */
function EventColorPicker({ plan }: { plan: EventPlan }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useAdminAction();

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <button
            type="button"
            className={cn("flex size-5 shrink-0 items-center justify-center rounded-md hover:bg-muted", pending && "opacity-50")}
            aria-label={`Colour for ${plan.event.name}`}
          />
        }
      >
        <span className="size-2.5 rounded-full ring-1 ring-foreground/10" style={{ backgroundColor: plan.event.color }} />
      </PopoverTrigger>
      <PopoverContent className="w-auto p-2">
        <div className="flex flex-wrap gap-2.5">
          {OPPORTUNITY_COLORS.map((c) => {
            const selected = plan.event.color === c.value;
            return (
              <button
                key={c.value}
                type="button"
                aria-label={c.name}
                title={c.name}
                aria-pressed={selected}
                onClick={() => {
                  setOpen(false);
                  void run(() => setEventColorAction(plan.event.id, c.value), "Colour updated").then((r) => {
                    if (r.ok) toast.success("Colour updated");
                    else toast.error(r.error);
                  });
                }}
                className={cn(
                  "flex size-6 items-center justify-center rounded-full ring-offset-2 ring-offset-popover transition-shadow",
                  selected ? "ring-2 ring-primary" : "hover:ring-2 hover:ring-border",
                )}
                style={{ backgroundColor: c.value }}
              >
                {selected && <CheckIcon className="t-swatch-check size-3.5 text-background" aria-hidden />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
