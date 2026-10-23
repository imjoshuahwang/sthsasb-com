// In-memory backend with realistic seed data. Survives HMR via globalThis.
// This is what every page runs on until DATA_BACKEND=supabase exists.
// Domain methods live in ./mock/*; this file composes them into one DataAPI.

import type { DataAPI } from "./api";
import { NotFoundError, pacificToday } from "./core";
import { accountsDb } from "./mock/accounts";
import { opportunitiesDb } from "./mock/opportunities";
import { eventsDb } from "./mock/events";
import { signupsDb } from "./mock/signups";
import { slipsDb } from "./mock/slips";
import { hoursDb } from "./mock/hours";
import { clubsDb } from "./mock/clubs";
import { triageDb } from "./mock/triage";
import { adminDb } from "./mock/admin";
import { calendarDb } from "./mock/calendar";
import { notificationsDb } from "./mock/notifications";
import { recapDb } from "./mock/recap";
import { tablesDb } from "./mock/tables";
import { calendarFeedDb } from "./mock/calendar-feed";
import { crewsDb } from "./mock/crews";
import { ltaPlanDb } from "./mock/lta-plan";
import { rotaDb } from "./mock/rota";

export { NotFoundError, pacificToday };
export { DEMO_STUDENT, DEMO_STUDENT_PASSWORD } from "./mock/store";

export const mockDb: DataAPI = {
  ...accountsDb,
  ...opportunitiesDb,
  ...eventsDb,
  ...signupsDb,
  ...hoursDb,
  ...clubsDb,
  ...triageDb,
  ...adminDb,
  ...calendarDb,
  ...slipsDb,
  ...notificationsDb,
  ...recapDb,
  ...tablesDb,
  ...calendarFeedDb,
  ...crewsDb,
  ...rotaDb,
  ...ltaPlanDb,
};
