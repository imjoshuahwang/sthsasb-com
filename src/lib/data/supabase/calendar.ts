import type { AppSettings, CalendarAPI, SchoolDay } from "../api/calendar";
import { isDayType, isSettingKey, validateSchoolDayInput, validateSetting } from "../core/school-calendar";
import { DataRejection } from "../errors";
import { client } from "./helpers";

type DayRow = { day: string; school_year: string; day_type: string; note: string | null; source: string };

function fromRow(r: DayRow): SchoolDay {
  if (!isDayType(r.day_type)) throw new Error(`school_days row ${r.day} has unknown day_type ${r.day_type}`);
  return { day: r.day, schoolYear: r.school_year, dayType: r.day_type, note: r.note, source: r.source === "seed" ? "seed" : "staff" };
}

/** GZxxx and CHECK violations are expected refusals; anything else is a failure. */
function rejectOrThrow(what: string, error: { code?: string; message: string }): never {
  if (error.code === "23514" || (error.code ?? "").startsWith("GZ")) throw new DataRejection(400, error.message);
  throw new Error(`${what} failed: ${error.message}`);
}

async function readSettings(): Promise<AppSettings> {
  const { data, error } = await client().from("app_settings").select("key, value");
  if (error) throw new Error(`app_settings read failed: ${error.message}`);
  const out: AppSettings = {};
  for (const r of data ?? []) if (isSettingKey(r.key)) out[r.key] = r.value;
  return out;
}

async function readDay(day: string): Promise<SchoolDay | null> {
  const { data, error } = await client().from("school_days").select("day, school_year, day_type, note, source").eq("day", day).maybeSingle();
  if (error) throw new Error(`school_days read failed: ${error.message}`);
  return data ? fromRow(data) : null;
}

export const calendarDb: CalendarAPI = {
  getSchoolDay: readDay,
  async listSchoolDays(from, to) {
    const { data, error } = await client().from("school_days").select("day, school_year, day_type, note, source")
      .gte("day", from).lte("day", to).order("day", { ascending: true }).limit(1000);
    if (error) throw new Error(`school_days list failed: ${error.message}`);
    return (data ?? []).map(fromRow);
  },
  async setSchoolDay({ day, dayType, note, actor }) {
    validateSchoolDayInput(day, dayType, note);
    const { error } = await client().rpc("set_school_day", { p_day: day, p_day_type: dayType, p_note: note ?? null, p_actor: actor });
    if (error) rejectOrThrow("set_school_day", error);
    const saved = await readDay(day);
    if (!saved) throw new Error(`set_school_day wrote no row for ${day}`);
    return saved;
  },
  getSettings: readSettings,
  async setSetting({ key, value, actor }) {
    validateSetting(key, value);
    const { error } = await client().rpc("set_app_setting", { p_key: key, p_value: value as never, p_actor: actor });
    if (error) rejectOrThrow("set_app_setting", error);
    return readSettings();
  },
};
