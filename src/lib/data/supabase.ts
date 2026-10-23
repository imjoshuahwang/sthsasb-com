// Supabase-backed DataAPI implementation. Talks to Postgres with the
// service role key (bypasses RLS — see supabase/migrations/0001_init.sql for
// why that's safe: every mutation here writes its own audit_log row, and
// this module is only ever imported server-side).
//
// The Supabase client is created lazily (see client() below) so importing
// this file — which src/lib/data/index.ts always does — never throws when
// DATA_BACKEND=mock and no Supabase env vars are set.
//
// Confirmed-vs-waitlist mirrors mock.ts exactly: never stored, always
// derived from active signups for an opportunity ordered by created_at,
// capped at capacity. See resolveRows() below.
import type { DataAPI } from "./api";
import { accountsDb } from "./supabase/accounts";
import { opportunitiesDb } from "./supabase/opportunities";
import { eventsDb } from "./supabase/events";
import { seriesDb } from "./supabase/series";
import { signupsDb } from "./supabase/signups";
import { slipsDb } from "./supabase/slips";
import { hoursDb } from "./supabase/hours";
import { clubsDb } from "./supabase/clubs";
import { triageDb } from "./supabase/triage";
import { adminDb } from "./supabase/admin";
import { calendarDb } from "./supabase/calendar";
import { notificationsDb } from "./supabase/notifications";
import { recapDb } from "./supabase/recap";
import { tablesDb } from "./supabase/tables";
import { calendarFeedDb } from "./supabase/calendar-feed";
import { crewsDb } from "./supabase/crews";
import { ltaPlanDb } from "./supabase/lta-plan";
import { rotaDb } from "./supabase/rota";
import { bindSupabaseDb } from "./supabase/registry";

export { NotFoundError, pacificToday } from "./core";
export { loadAccountStatusRows, setClientForTests } from "./supabase/helpers";
export { startTriageIndependentReads } from "./supabase/triage";

export const supabaseDb: DataAPI = {
  ...accountsDb,
  ...opportunitiesDb,
  ...eventsDb,
  ...seriesDb,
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

bindSupabaseDb(supabaseDb);
