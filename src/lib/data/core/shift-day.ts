import { z } from "zod";
import { schoolDateOf, schoolDateSchema, schoolTimeOf, schoolWallClockToInstant, timeOfDaySchema } from "../../opportunities/schedule";

export const shiftDaySchema = z.object({
  date: schoolDateSchema,
  start: timeOfDaySchema,
  end: timeOfDaySchema,
  slotMinutes: z.number().int().min(1).max(1439),
  capacity: z.number().int().min(1),
  remainder: z.enum(["drop", "shorten"]),
});

export type ShiftDayInput = z.input<typeof shiftDaySchema>;
export interface GeneratedSlot {
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  capacity: number;
  startsAt: string;
  endsAt: string;
}

/** Splits one school-local day; no slot may continue into another day. */
export function generateShiftDay(input: ShiftDayInput): GeneratedSlot[] {
  const value = shiftDaySchema.parse(input);
  const minute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const start = minute(value.start);
  const end = minute(value.end);
  if (end <= start) throw new Error("End time must be after start time on the same school day.");
  const count = Math.ceil((end - start) / value.slotMinutes);
  if (count > 200) throw new Error("A day can contain at most 200 shifts.");
  const clock = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const slots: GeneratedSlot[] = [];
  for (let from = start; from < end; from += value.slotMinutes) {
    const to = Math.min(from + value.slotMinutes, end);
    if (to - from < value.slotMinutes && value.remainder === "drop") break;
    const startTime = clock(from);
    const endTime = clock(to);
    const startsAt = schoolWallClockToInstant(value.date, startTime).toISOString();
    const endsAt = schoolWallClockToInstant(value.date, endTime).toISOString();
    if (schoolDateOf(startsAt) !== value.date || schoolDateOf(endsAt) !== value.date || schoolTimeOf(endsAt) !== endTime || Date.parse(endsAt) <= Date.parse(startsAt)) {
      throw new Error("Every shift must stay within the selected school day.");
    }
    slots.push({ date: value.date, startTime, endTime, durationMinutes: to - from, capacity: value.capacity, startsAt, endsAt });
  }
  if (slots.length === 0) throw new Error("The range is shorter than one slot. Choose a shorter slot or shorten the last one.");
  return slots;
}
