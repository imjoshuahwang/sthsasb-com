"use client";

// The opportunity board, grouped the way the ASB advisor thinks: one card per EVENT,
// with its dated shifts listed underneath. A backfilled legacy event has
// exactly one shift, which is the common case rather than the edge case — so a
// one-shift card has to read as a single thing, not as a container with one
// lonely row in it.

import { schoolDateOf } from "@/lib/opportunities/schedule";
import { EmptyState } from "@/components/shell/empty-state";
import type { DayType } from "@/lib/data/core/school-calendar";
import type { EventPlan } from "@/lib/types";
import { ExportCsvButton } from "@/components/admin/export-csv-button";
import { todayStamp } from "@/components/admin/csv";
import { EventCard } from "@/components/admin/opportunity-planner/event-card";
import { NewEventButton } from "@/components/admin/opportunity-planner/planner-launcher";
import { RoadmapSeedButton } from "@/components/admin/opportunity-planner/roadmap-seed-button";
import { ShiftDayButton } from "@/components/admin/opportunity-planner/shift-day-launcher";

export function OpportunitiesGrid({ plans, dayTypes }: { plans: EventPlan[]; dayTypes?: Record<string, DayType> }) {
  const csvRows = plans.flatMap((plan) =>
    plan.shifts.map((o) => ({
      event: plan.event.name,
      title: o.title,
      date: schoolDateOf(o.startsAt),
      startsAt: o.startsAt,
      endsAt: o.endsAt,
      location: o.location,
      category: o.category,
      capacity: o.capacity,
      hoursValue: o.hoursValue,
      bonusHours: o.bonusHours,
      status: o.status,
      confirmed: o.confirmedCount,
      waitlist: o.waitlistCount,
      spotsLeft: o.spotsLeft,
    })),
  );
  const shiftTotal = csvRows.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-medium text-foreground">Opportunities</h2>
          <p className="text-sm text-muted-foreground">
            {plans.length} {plans.length === 1 ? "event" : "events"} · {shiftTotal}{" "}
            {shiftTotal === 1 ? "shift" : "shifts"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <ExportCsvButton rows={csvRows} filename={`asb-opportunities-${todayStamp()}.csv`} />
          <RoadmapSeedButton />
          <ShiftDayButton />
          <NewEventButton dayTypes={dayTypes} />
        </div>
      </div>

      {plans.length === 0 ? (
        <EmptyState
          title="No events yet"
          hint="An event is the thing you plan once — Homecoming setup, Friday workroom — and the shifts are the dates students sign up for."
        />
      ) : (
        <div className="flex flex-col divide-y divide-border border-y border-border">
          {plans.map((plan) => (
            <EventCard key={plan.event.id} plan={plan} />
          ))}
        </div>
      )}
    </div>
  );
}
