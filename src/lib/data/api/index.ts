import type { AccountsAPI } from "./accounts";
import type { OpportunitiesAPI } from "./opportunities";
import type { EventsAPI } from "./events";
import type { SeriesAPI } from "./series";
import type { SignupsAPI } from "./signups";
import type { HoursAPI } from "./hours";
import type { CommsAPI } from "./comms";
import type { TriageAPI } from "./triage";
import type { AdminAPI } from "./admin";
import type { CalendarAPI } from "./calendar";
import type { SlipsAPI } from "./slips";
import type { NotificationsAPI } from "./notifications";
import type { TablesAPI } from "./tables";
import type { CalendarFeedAPI } from "./calendar-feed";
import type { CrewsAPI } from "./crews";
import type { RecapAPI } from "./recap";
import type { RotaAPI } from "./rota";
import type { WalkInsAPI } from "./walkins";

export interface DataAPI extends
  AccountsAPI,
  OpportunitiesAPI,
  EventsAPI,
  SeriesAPI,
  SignupsAPI,
  HoursAPI,
  CommsAPI,
  TriageAPI,
  AdminAPI,
  CalendarAPI,
  SlipsAPI,
  NotificationsAPI,
  RecapAPI,
  TablesAPI,
  CalendarFeedAPI,
  CrewsAPI,
  RotaAPI,
  WalkInsAPI {}
