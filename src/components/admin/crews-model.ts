// Pure helpers for the crews page: no React, no I/O, so the form rules are
// testable without a DOM. The server actions re-validate everything.

import type { OpportunitySchedule } from "@/lib/types";

/** Emails typed or pasted into a box: split on commas, spaces or lines. */
export function parseEmails(text: string): string[] {
  return [...new Set(text.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))];
}

export interface PracticeForm {
  title: string;
  spot: string;
  startTime: string;
  durationMinutes: string;
  hoursValue: string;
  weekdays: number[];
  startsOn: string;
  endsOn: string;
}

export interface PracticeInput {
  template: {
    title: string; location: string; startTime: string; durationMinutes: number; hoursValue: number;
  };
  schedule: OpportunitySchedule;
}

/** A weekly practice with a spot. Returns the first problem as a sentence. */
export function buildPractice(form: PracticeForm): { error: string } | { input: PracticeInput } {
  const title = form.title.trim();
  const location = form.spot.trim();
  if (!title) return { error: "Give the practice a title." };
  if (!location) return { error: "Where do they meet? Enter the practice spot." };
  if (!form.startTime) return { error: "Pick a start time." };
  const durationMinutes = Number(form.durationMinutes);
  if (!Number.isInteger(durationMinutes) || durationMinutes < 1) return { error: "Enter the length in minutes." };
  const hoursValue = Number(form.hoursValue);
  if (!Number.isFinite(hoursValue) || hoursValue < 0) return { error: "Enter the hours each practice is worth." };
  if (form.weekdays.length === 0) return { error: "Pick at least one weekday." };
  if (!form.startsOn || !form.endsOn) return { error: "Pick a first and last date." };
  if (form.endsOn < form.startsOn) return { error: "The last date is before the first." };
  return {
    input: {
      template: { title, location, startTime: form.startTime, durationMinutes, hoursValue },
      schedule: {
        kind: "weekly", interval: 1, weekdays: [...form.weekdays].sort((a, b) => a - b),
        startsOn: form.startsOn, endsOn: form.endsOn,
      },
    },
  };
}
