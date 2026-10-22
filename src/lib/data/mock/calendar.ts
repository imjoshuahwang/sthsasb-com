import type { CalendarAPI } from "../api/calendar";
import { schoolYearOfDate, validateSchoolDayInput, validateSetting } from "../core/school-calendar";
import { log, store } from "./store";

export const calendarDb: CalendarAPI = {
  async getSchoolDay(day) {
    const d = store().schoolDays.get(day);
    return d ? { ...d } : null;
  },
  async listSchoolDays(from, to) {
    return [...store().schoolDays.values()]
      .filter((d) => d.day >= from && d.day <= to)
      .sort((a, b) => a.day.localeCompare(b.day))
      .map((d) => ({ ...d }));
  },
  async setSchoolDay({ day, dayType, note, actor }) {
    validateSchoolDayInput(day, dayType, note);
    const s = store();
    const row = { day, schoolYear: schoolYearOfDate(day), dayType, note: note?.trim() || null, source: "staff" as const };
    s.schoolDays.set(day, row);
    log(s, actor, "calendar.set_day", "school_day", day, `Set ${day} to ${dayType}`);
    return { ...row };
  },
  async getSettings() {
    return Object.fromEntries(store().settings);
  },
  async setSetting({ key, value, actor }) {
    validateSetting(key, value);
    const s = store();
    s.settings.set(key, value);
    log(s, actor, "settings.set", "app_setting", key, `Changed setting ${key}`);
    return Object.fromEntries(s.settings);
  },
};
