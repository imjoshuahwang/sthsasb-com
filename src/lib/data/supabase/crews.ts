import type { DataAPI } from "../api";
import type { Crew, CrewSession } from "../api/crews";
import { DataRejection } from "../errors";
import { opportunityScheduleSchema, expandSchedule, shiftTemplateSchema } from "../../opportunities";
import {
  CREW_EVENT_COLOR, CREW_PRACTICE_CAPACITY, checkInVia, crewRejection, nextPractice,
  normalizeCrewEmails, validateCrewInput,
} from "../core/crews";
import { rosterRejection } from "../core/hours-batches";
import { OpportunityRow } from "./rows";
import { client, shiftInsert, resolveForOpportunity } from "./helpers";
import { signupsDb } from "./signups";

interface CrewRow {
  id: string; kind: "class" | "club"; class_year: number | null; club_name: string | null;
  name: string; event_id: string; created_by: string; created_at: string; archived_at: string | null;
}

const crewFromRow = (r: CrewRow): Crew => ({
  id: r.id, kind: r.kind, classYear: r.class_year, clubName: r.club_name, name: r.name,
  eventId: r.event_id, createdBy: r.created_by, createdAt: r.created_at, archivedAt: r.archived_at,
});

const sessionFromRow = (r: OpportunityRow): CrewSession => ({
  opportunityId: r.id, startsAt: r.starts_at, endsAt: r.ends_at, spot: r.location,
});

/** The rejections the mock throws: GZ030 (no such crew), GZ009 (names who). */
function crewRpcError(error: { code?: string; message: string; details?: string | null }, fn: string): Error {
  if (error.code === "GZ030") return crewRejection("GZ030");
  if (error.code === "GZ009") return rosterRejection(error.details);
  if (error.code === "22023") return new DataRejection(400, error.message);
  return new Error(`${fn} failed: ${error.message}`);
}

async function getCrewRow(crewId: string): Promise<CrewRow> {
  const { data, error } = await client().from("crews").select("*").eq("id", crewId).maybeSingle();
  if (error) throw new Error(`crews select failed: ${error.message}`);
  if (!data) throw crewRejection("GZ030");
  return data as CrewRow;
}

async function seriesIdsOf(crewId: string): Promise<string[]> {
  const { data, error } = await client().from("crew_practices").select("series_id").eq("crew_id", crewId);
  if (error) throw new Error(`crew_practices select failed: ${error.message}`);
  return (data ?? []).map((r) => (r as { series_id: string }).series_id);
}

/** A crew's dated practices, earliest first. `fromIso` keeps only ones not yet ended. */
async function practiceRows(seriesIds: string[], fromIso?: string): Promise<OpportunityRow[]> {
  if (seriesIds.length === 0) return [];
  let q = client().from("opportunities").select("*").in("series_id", seriesIds).is("archived_at", null);
  if (fromIso) q = q.gt("ends_at", fromIso);
  const { data, error } = await q.order("starts_at", { ascending: true });
  if (error) throw new Error(`opportunities select failed: ${error.message}`);
  return (data ?? []) as OpportunityRow[];
}

export const crewsDb: Pick<
  DataAPI,
  "createCrew" | "listCrews" | "listCrewMembers" | "addCrewMembers" | "removeCrewMembers" | "createCrewPractice" | "listCrewPractices" | "getMyCrews" | "checkInCrewPractice"
> = {
  async createCrew({ location, actor, ...input }) {
    const v = validateCrewInput(input);
    const sb = client();
    const { data, error } = await sb.rpc("create_crew", {
      p_actor: actor, p_kind: v.kind, p_class_year: v.classYear, p_club_name: v.clubName,
      p_name: v.name, p_location: location ?? null,
    });
    if (error) throw crewRpcError(error, "create_crew");
    return crewFromRow(await getCrewRow(data as string));
  },

  async listCrews() {
    const { data, error } = await client().from("crews").select("*").is("archived_at", null).order("name", { ascending: true });
    if (error) throw new Error(`crews list failed: ${error.message}`);
    return ((data ?? []) as CrewRow[]).map(crewFromRow);
  },

  async listCrewMembers(crewId) {
    await getCrewRow(crewId);
    const { data, error } = await client().from("crew_members").select("student_email").eq("crew_id", crewId);
    if (error) throw new Error(`crew_members list failed: ${error.message}`);
    return (data ?? []).map((r) => (r as { student_email: string }).student_email).sort();
  },

  async addCrewMembers({ crewId, emails, actor }) {
    const list = normalizeCrewEmails(emails);
    const { data, error } = await client().rpc("add_crew_members", { p_crew_id: crewId, p_emails: list, p_actor: actor });
    if (error) throw crewRpcError(error, "add_crew_members");
    return data as number;
  },

  async removeCrewMembers({ crewId, emails, actor }) {
    const { data, error } = await client().rpc("remove_crew_members", { p_crew_id: crewId, p_emails: emails, p_actor: actor });
    if (error) throw crewRpcError(error, "remove_crew_members");
    return data as number;
  },

  async createCrewPractice({ crewId, template: input, schedule: rawSchedule, actor }) {
    const template = shiftTemplateSchema.parse({ ...input, capacity: CREW_PRACTICE_CAPACITY });
    const schedule = opportunityScheduleSchema.parse(rawSchedule);
    const added = expandSchedule(schedule, template).map((occ) => shiftInsert({
      eventId: "", seriesId: null, template, startsAt: occ.startsAt, endsAt: occ.endsAt,
      status: "open", publishAt: null, imageUrl: null, color: CREW_EVENT_COLOR, category: "", createdBy: actor,
    }));
    const { data, error } = await client().rpc("create_crew_practice", {
      p_crew_id: crewId, p_actor: actor,
      p_series: {
        title: template.title, description: template.description, location: template.location,
        start_time: template.startTime, duration_minutes: template.durationMinutes, capacity: template.capacity,
        hours_value: template.hoursValue, bonus_hours: template.bonusHours, schedule,
      },
      p_added: added,
    });
    if (error) throw crewRpcError(error, "create_crew_practice");
    const out = data as { series_id: string; added: number };
    return { seriesId: out.series_id, added: out.added };
  },

  async listCrewPractices(crewId) {
    await getCrewRow(crewId);
    return (await practiceRows(await seriesIdsOf(crewId))).map(sessionFromRow);
  },

  async getMyCrews(studentEmail) {
    const sb = client();
    const email = studentEmail.trim().toLowerCase();
    const { data: mem, error } = await sb.from("crew_members").select("crew_id").eq("student_email", email);
    if (error) throw new Error(`crew_members select failed: ${error.message}`);
    const ids = (mem ?? []).map((r) => (r as { crew_id: string }).crew_id);
    if (ids.length === 0) return [];
    const [crewsRes, pracRes] = await Promise.all([
      sb.from("crews").select("*").in("id", ids).is("archived_at", null).order("name", { ascending: true }),
      sb.from("crew_practices").select("crew_id, series_id").in("crew_id", ids),
    ]);
    if (crewsRes.error) throw new Error(`crews select failed: ${crewsRes.error.message}`);
    if (pracRes.error) throw new Error(`crew_practices select failed: ${pracRes.error.message}`);
    const links = (pracRes.data ?? []) as { crew_id: string; series_id: string }[];
    const nowIso = new Date().toISOString();
    const shifts = await practiceRows(links.map((l) => l.series_id), nowIso);
    const now = Date.now();
    return ((crewsRes.data ?? []) as CrewRow[]).map((row) => {
      const mine = new Set(links.filter((l) => l.crew_id === row.id).map((l) => l.series_id));
      const sessions = shifts.filter((o) => o.series_id && mine.has(o.series_id)).map(sessionFromRow);
      const next = nextPractice(sessions, now);
      return { crew: crewFromRow(row), nextPractice: next, spot: next?.spot ?? null };
    });
  },

  async checkInCrewPractice(input) {
    const sb = client();
    const { data: opp, error } = await sb.from("opportunities").select("series_id").eq("id", input.opportunityId).maybeSingle();
    if (error) throw new Error(`opportunities select failed: ${error.message}`);
    const seriesId = (opp as { series_id: string | null } | null)?.series_id ?? null;
    let members: string[] | null = null;
    if (seriesId) {
      const { data: link, error: linkErr } = await sb.from("crew_practices").select("crew_id").eq("series_id", seriesId).maybeSingle();
      if (linkErr) throw new Error(`crew_practices select failed: ${linkErr.message}`);
      if (link) {
        const { data: mem, error: memErr } = await sb.from("crew_members").select("student_email")
          .eq("crew_id", (link as { crew_id: string }).crew_id);
        if (memErr) throw new Error(`crew_members select failed: ${memErr.message}`);
        members = (mem ?? []).map((r) => (r as { student_email: string }).student_email);
      }
    }
    const su = await checkInVia(signupsDb, members, input);
    const resolved = (await resolveForOpportunity(sb, input.opportunityId)).find((x) => x.id === su.id);
    if (!resolved) throw new Error("check-in signup not found");
    return resolved;
  },
};
