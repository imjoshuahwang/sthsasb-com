import type { AccountsAPI } from "./accounts";
import type { OpportunitiesAPI } from "./opportunities";
import type { EventsAPI } from "./events";
import type { SeriesAPI } from "./series";
import type { SignupsAPI } from "./signups";
import type { HoursAPI } from "./hours";
import type { ClubsAPI } from "./clubs";
import type { TriageAPI } from "./triage";
import type { AdminAPI } from "./admin";
import type { CalendarAPI } from "./calendar";

export interface DataAPI extends
  AccountsAPI,
  OpportunitiesAPI,
  EventsAPI,
  SeriesAPI,
  SignupsAPI,
  HoursAPI,
  ClubsAPI,
  TriageAPI,
  AdminAPI,
  CalendarAPI {}
