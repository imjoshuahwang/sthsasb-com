import type { DataAPI } from "./api";
import type { DayType } from "./core/school-calendar";
import { weekKeyOf } from "./core/tables";
import { schoolDateOf } from "../opportunities/schedule";

export interface TodayBoard {
  day: string;
  dayType: DayType | null;
  note: string | null;
  lta: { name: string; memberNames: string[] } | null;
  crews: { id: string; name: string; startsAt: string; spot: string }[];
  shifts: { id: string; title: string; roleLabel: string | null; startsAt: string; endsAt: string; location: string; capacity: number; confirmedCount: number; status: string }[];
}

/** Shared read model: both the mock and Supabase backends implement these DataAPI reads. */
export async function loadToday(db: DataAPI, now: Date | string): Promise<TodayBoard> {
  const day = typeof now === "string" ? now : schoolDateOf(now);
  const [schoolDay, slots, opportunities, crews] = await Promise.all([
    db.getSchoolDay(day),
    db.listLtaSlots(weekKeyOf(day), weekKeyOf(day)),
    db.listOpportunities(),
    db.listCrews(),
  ]);
  const slot = schoolDay?.dayType === "minimum" || schoolDay?.dayType === "no_school"
    ? null : slots.find((item) => item.date === day) ?? null;
  const table = slot ? (await db.listTables()).find((item) => item.id === slot.tableId) : null;
  const practices = await Promise.all(crews.map(async (crew) => ({
    crew,
    today: (await db.listCrewPractices(crew.id)).filter((practice) => schoolDateOf(practice.startsAt) === day),
  })));
  const crewEventIds = new Set(crews.map((crew) => crew.eventId));
  return {
    day,
    dayType: schoolDay?.dayType ?? null,
    note: schoolDay?.note ?? null,
    lta: table ? { name: table.name, memberNames: table.members.map((member) => member.name) } : null,
    crews: practices.flatMap(({ crew, today }) => today.map((practice) => ({
      id: crew.id, name: crew.name, startsAt: practice.startsAt, spot: practice.spot,
    }))).sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
    shifts: opportunities.filter((opportunity) => schoolDateOf(opportunity.startsAt) === day && !crewEventIds.has(opportunity.eventId))
      .map(({ id, title, roleLabel, startsAt, endsAt, location, capacity, confirmedCount, status }) => ({ id, title, roleLabel: roleLabel ?? null, startsAt, endsAt, location, capacity, confirmedCount, status })),
  };
}
