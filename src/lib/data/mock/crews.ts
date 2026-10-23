import type { Opportunity, OpportunityEvent, OpportunitySeries } from "../../types";
import type { DataAPI } from "../api";
import type { Crew, CrewSession } from "../api/crews";
import { opportunityScheduleSchema, expandSchedule, shiftTemplateSchema } from "../../opportunities";
import {
  CREW_EVENT_COLOR, CREW_PRACTICE_CAPACITY, checkInVia, crewRejection, nextPractice,
  normalizeCrewEmails, validateCrewInput,
} from "../core/crews";
import { rosterRejection } from "../core/hours-batches";
import { planId, store, log } from "./store";
import { buildShift, resolve } from "./helpers";
import { signupsDb } from "./signups";

type S = ReturnType<typeof store>;

function crewOf(s: S, crewId: string): Crew {
  const c = s.crews.find((x) => x.id === crewId);
  if (!c) throw crewRejection("GZ030");
  return c;
}

const sessionOf = (o: Opportunity): CrewSession => ({
  opportunityId: o.id, startsAt: o.startsAt, endsAt: o.endsAt, spot: o.location,
});

function practicesOf(s: S, crewId: string): CrewSession[] {
  const series = new Set(s.crewPractices.filter((p) => p.crewId === crewId).map((p) => p.seriesId));
  return s.opportunities
    .filter((o) => o.seriesId && series.has(o.seriesId) && !o.archivedAt)
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .map(sessionOf);
}

const membersOf = (s: S, crewId: string) =>
  s.crewMembers.filter((m) => m.crewId === crewId).map((m) => m.email).sort();

export const crewsDb: Pick<
  DataAPI,
  "createCrew" | "listCrews" | "listCrewMembers" | "addCrewMembers" | "removeCrewMembers" | "createCrewPractice" | "listCrewPractices" | "getMyCrews" | "checkInCrewPractice"
> = {
  async createCrew({ location, actor, ...input }) {
    const s = store();
    const v = validateCrewInput(input);
    const now = new Date().toISOString();
    const ev: OpportunityEvent = {
      id: planId(s, "ev"), name: v.name, welcomeMessage: "", category: "", defaultLocation: location ?? "",
      color: CREW_EVENT_COLOR, createdBy: actor, createdAt: now,
    };
    const crew: Crew = {
      id: planId(s, "cr"), kind: v.kind, classYear: v.classYear, clubName: v.clubName, name: v.name,
      eventId: ev.id, createdBy: actor, createdAt: now, archivedAt: null,
    };
    s.events.push(ev);
    s.crews.push(crew);
    log(s, actor, "crew.create", "crew", crew.id, `Created crew "${crew.name}"`);
    return crew;
  },

  async listCrews() {
    return store().crews.filter((c) => !c.archivedAt).sort((a, b) => a.name.localeCompare(b.name));
  },

  async listCrewMembers(crewId) {
    const s = store();
    crewOf(s, crewId);
    return membersOf(s, crewId);
  },

  async addCrewMembers({ crewId, emails, actor }) {
    const s = store();
    crewOf(s, crewId);
    const list = normalizeCrewEmails(emails);
    const missing = list.filter((e) => !s.roster.has(e));
    if (missing.length) throw rosterRejection(missing.join(","));
    const fresh = list.filter((e) => !s.crewMembers.some((m) => m.crewId === crewId && m.email === e));
    for (const email of fresh) s.crewMembers.push({ crewId, email });
    log(s, actor, "crew.members_add", "crew", crewId, `Added ${fresh.length} of ${list.length} students`);
    return fresh.length;
  },

  async removeCrewMembers({ crewId, emails, actor }) {
    const s = store();
    crewOf(s, crewId);
    const gone = new Set(emails.map((e) => e.trim().toLowerCase()));
    const before = s.crewMembers.length;
    s.crewMembers = s.crewMembers.filter((m) => !(m.crewId === crewId && gone.has(m.email)));
    const removed = before - s.crewMembers.length;
    log(s, actor, "crew.members_remove", "crew", crewId, `Removed ${removed} students`);
    return removed;
  },

  async createCrewPractice({ crewId, template: input, schedule: rawSchedule, actor }) {
    const s = store();
    const crew = crewOf(s, crewId);
    const seqBefore = s.seq;
    const planSeqBefore = s.planSeq;
    try {
      const template = shiftTemplateSchema.parse({ ...input, capacity: CREW_PRACTICE_CAPACITY });
      const schedule = opportunityScheduleSchema.parse(rawSchedule);
      const now = new Date().toISOString();
      const series: OpportunitySeries = {
        id: planId(s, "sr"), eventId: crew.eventId, template, schedule, createdBy: actor, createdAt: now,
      };
      const shifts = expandSchedule(schedule, template).map((occ) => buildShift(s, {
        eventId: crew.eventId, seriesId: series.id, template, startsAt: occ.startsAt, endsAt: occ.endsAt,
        status: "open", publishAt: null, imageUrl: null, color: CREW_EVENT_COLOR, category: "",
        createdBy: actor, createdAt: now,
      }));
      s.series.push(series);
      s.opportunities.push(...shifts);
      s.crewPractices.push({ crewId, seriesId: series.id });
      log(s, actor, "crew.practice_create", "crew", crewId, `Scheduled ${shifts.length} practices`);
      return { seriesId: series.id, added: shifts.length };
    } catch (err) {
      s.seq = seqBefore;
      s.planSeq = planSeqBefore;
      throw err;
    }
  },

  async listCrewPractices(crewId) {
    const s = store();
    crewOf(s, crewId);
    return practicesOf(s, crewId);
  },

  async getMyCrews(studentEmail) {
    const s = store();
    const email = studentEmail.trim().toLowerCase();
    const now = Date.now();
    return s.crewMembers
      .filter((m) => m.email === email)
      .map((m) => crewOf(s, m.crewId))
      .filter((c) => !c.archivedAt)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((crew) => {
        const next = nextPractice(practicesOf(s, crew.id), now);
        return { crew, nextPractice: next, spot: next?.spot ?? null };
      });
  },

  async checkInCrewPractice(input) {
    const s = store();
    const opp = s.opportunities.find((o) => o.id === input.opportunityId);
    const link = opp?.seriesId ? s.crewPractices.find((p) => p.seriesId === opp.seriesId) : undefined;
    const members = link ? membersOf(s, link.crewId) : null;
    const su = await checkInVia(signupsDb, members, input);
    return resolve(store(), input.opportunityId).find((x) => x.id === su.id)!;
  },
};
