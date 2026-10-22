import type { DayType, SettingKey } from "../core/school-calendar";

export interface SchoolDay {
  /** Local calendar date, "YYYY-MM-DD". */
  day: string;
  schoolYear: string;
  dayType: DayType;
  note: string | null;
  source: "seed" | "staff";
}

/** Only settings that have been set appear; values are JSON (number, string, object). */
export type AppSettings = Partial<Record<SettingKey, unknown>>;

export interface CalendarAPI {
  /** The day's type, or null when the date isn't on the calendar (weekend, out of range). */
  getSchoolDay(day: string): Promise<SchoolDay | null>;
  /** Calendar rows with from <= day <= to (inclusive), oldest first. */
  listSchoolDays(from: string, to: string): Promise<SchoolDay[]>;
  /** Staff edit of one day; the row's source becomes "staff". Rejects a bad date, type or note. */
  setSchoolDay(input: { day: string; dayType: DayType; note?: string | null; actor: string }): Promise<SchoolDay>;
  getSettings(): Promise<AppSettings>;
  /** Rejects an unknown setting name or a value that breaks that setting's rule. */
  setSetting(input: { key: SettingKey; value: unknown; actor: string }): Promise<AppSettings>;
}
