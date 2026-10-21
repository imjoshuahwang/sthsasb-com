import { differenceInCalendarDays, format } from "date-fns";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import type { OpportunityWithCounts, StudentSummary } from "@/lib/types";

export type ContributorRank = {
  email: string;
  fullName: string;
  hours: number;
  rank: number;
  tied: boolean;
};

/**
 * Mirrors the public leaderboard's student-only, hours-descending and
 * name-ascending rules. The rank is competition-style: 1, 1, 3 rather than
 * assigning two people different places for the same approved total.
 */
export function rankContributors(
  roster: StudentSummary[],
  fullName: (name: string) => string,
): ContributorRank[] {
  const ranked = roster
    .filter((student) => student.totalHours > 0)
    .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name))
    .slice(0, 5)
    .map((student, index, entries) => {
      const hours = Math.round(student.totalHours * 100) / 100;
      const previous = entries[index - 1];
      const next = entries[index + 1];
      const tied = previous?.totalHours === student.totalHours || next?.totalHours === student.totalHours;
      return {
        email: student.email,
        fullName: fullName(student.name),
        hours,
        rank: previous?.totalHours === student.totalHours
          ? entries.findIndex((entry) => entry.totalHours === student.totalHours) + 1
          : index + 1,
        tied,
      };
    });

  return ranked;
}

export type UpcomingState = {
  label: "Open" | "Full" | "Waitlisted" | "Unstaffed" | "Closed";
  detail: string;
  capacityLabel: string;
  filledPercent: number;
  urgency: string;
};

/** Dashboard-local wording for capacity and staffing; it never changes an
 * opportunity's status or its derived signup counts. */
export function upcomingState(opportunity: OpportunityWithCounts, now = new Date()): UpcomingState {
  const confirmed = Math.max(0, opportunity.confirmedCount);
  const capacity = Math.max(0, opportunity.capacity);
  const waitlisted = Math.max(0, opportunity.waitlistCount);
  const filledPercent = capacity === 0 ? 0 : Math.min(100, Math.round((confirmed / capacity) * 100));

  let label: UpcomingState["label"];
  let detail: string;
  if (opportunity.status === "closed") {
    label = "Closed";
    detail = "Signups are closed";
  } else if (confirmed === 0) {
    label = "Unstaffed";
    detail = "Needs its first student";
  } else if (opportunity.spotsLeft > 0) {
    label = "Open";
    detail = `${opportunity.spotsLeft} ${opportunity.spotsLeft === 1 ? "spot" : "spots"} left`;
  } else if (waitlisted > 0) {
    label = "Waitlisted";
    detail = `${waitlisted} ${waitlisted === 1 ? "student" : "students"} waiting`;
  } else {
    label = "Full";
    detail = "Waitlist open";
  }

  return {
    label,
    detail,
    capacityLabel: `${confirmed}/${capacity} confirmed${waitlisted > 0 ? ` · ${waitlisted} waitlisted` : ""}`,
    filledPercent,
    urgency: upcomingUrgency(schoolDateOf(opportunity.startsAt), now),
  };
}

/** Uses school civil dates, so an event does not become "tomorrow" merely
 * because the administrator's browser happens to be in another timezone. */
export function upcomingUrgency(startsOn: string, now = new Date()): string {
  const schoolToday = schoolDateOf(now);
  const daysAway = differenceInCalendarDays(
    new Date(`${startsOn}T12:00:00.000Z`),
    new Date(`${schoolToday}T12:00:00.000Z`),
  );
  if (daysAway <= 0) return "Today";
  if (daysAway === 1) return "Tomorrow";
  if (daysAway <= 7) return "This week";
  return format(new Date(`${startsOn}T12:00:00.000Z`), "EEE, MMM d");
}

/** A fresh install has no events and no students; only then is the guide shown. */
export function isFirstRun({ opportunityCount, studentCount }: { opportunityCount: number; studentCount: number }): boolean {
  return opportunityCount === 0 && studentCount === 0;
}

export const FIRST_RUN_STEPS = [
  { title: "Post an event", hint: "Create the first volunteer opportunity.", href: "/admin/opportunities", cta: "New event" },
  { title: "Students sign up", hint: "Share the link; students sign in and pick a shift.", href: "/admin/signups", cta: "See signups" },
  { title: "Confirm attendance", hint: "After the shift, approve who showed up in Triage.", href: "/admin/triage", cta: "Open triage" },
] as const;
