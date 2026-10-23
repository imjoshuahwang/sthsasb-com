import type { ShiftTemplate } from "@/lib/types";

export const EVENT_KINDS = [
  { value: "prom", label: "Prom" },
  { value: "homecoming", label: "Homecoming" },
  { value: "saint_showdown", label: "Saint Showdown" },
  { value: "club_rush", label: "Club Rush" },
  { value: "college_fair", label: "College Fair" },
] as const;

export type EventKind = (typeof EVENT_KINDS)[number]["value"];
export type EventRole = ShiftTemplate;

// These are starting points. The planner copies them into the draft, where
// staff can edit every role before publishing.
const role = (title: string, startTime: string, durationMinutes: number, capacity: number, location?: string):
  Pick<EventRole, "title" | "startTime" | "durationMinutes" | "capacity"> & { location?: string } =>
  ({ title, startTime, durationMinutes, capacity, ...(location ? { location } : {}) });

export const EVENT_ROLE_TEMPLATES: Record<EventKind, readonly ReturnType<typeof role>[]> = {
  prom: [role("Ticket table", "15:00", 120, 4, "Off campus"), role("Send-off", "17:00", 60, 6, "Off campus")],
  homecoming: [role("Setup", "14:00", 120, 8), role("Tickets", "16:00", 120, 4),
    role("Chaperone", "18:00", 180, 6), role("Teardown", "21:00", 60, 8)],
  saint_showdown: [role("Setup", "14:00", 90, 8), role("Tickets", "15:30", 120, 4),
    role("Chaperone", "17:30", 120, 6), role("Teardown", "19:30", 60, 8)],
  club_rush: [role("Setup", "10:00", 60, 8), role("Tickets", "11:00", 60, 2),
    role("Chaperone", "11:00", 120, 4), role("Teardown", "13:00", 60, 8)],
  college_fair: [role("Setup", "14:00", 60, 8), role("Tickets", "15:00", 90, 4),
    role("Chaperone", "15:00", 120, 6), role("Teardown", "17:00", 60, 8)],
};
