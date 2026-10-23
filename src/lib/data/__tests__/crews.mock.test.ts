import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { supabaseDb, setClientForTests } from "../supabase";
import { isDataRejection } from "../errors";
import { createFakeSupabase } from "./fake-supabase";

const ACTOR = "advisor@esuhsd.org";
const ALEX = "atran12@students.esuhsd.org";
const BAILEY = "blee34@students.esuhsd.org";
const template = {
  title: "Skit practice", description: "", location: "Room 803", startTime: "15:30",
  durationMinutes: 60, capacity: 1, hoursValue: 1.5, bonusHours: 0,
};
const schedule = { kind: "dates" as const, dates: ["2027-03-01", "2027-03-03"] };

async function rejection(p: Promise<unknown>) {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e && isDataRejection(e)).toBeTruthy();
  return e as { status: number; message: string };
}

describe("crews (mock backend)", () => {
  beforeEach(() => { delete (globalThis as { __asbStore?: unknown }).__asbStore; });

  it("creates a crew with its event, then adds and removes members", async () => {
    const crew = await mockDb.createCrew({ kind: "class", classYear: 2028, name: "Sophomore skit", actor: ACTOR });
    expect(await mockDb.listCrews()).toEqual([crew]);
    expect(await mockDb.addCrewMembers({ crewId: crew.id, emails: [ALEX, ` ${BAILEY.toUpperCase()}`, ALEX], actor: ACTOR })).toBe(2);
    expect(await mockDb.addCrewMembers({ crewId: crew.id, emails: [ALEX], actor: ACTOR })).toBe(0);
    expect(await mockDb.listCrewMembers(crew.id)).toEqual([ALEX, BAILEY]);
    expect(await mockDb.removeCrewMembers({ crewId: crew.id, emails: [BAILEY, "nobody@students.esuhsd.org"], actor: ACTOR })).toBe(1);
    expect(await mockDb.listCrewMembers(crew.id)).toEqual([ALEX]);
  });

  it("refuses off-roster students and unknown crews", async () => {
    const crew = await mockDb.createCrew({ kind: "club", clubName: "Robotics", name: "Robotics crew", actor: ACTOR });
    const off = await rejection(mockDb.addCrewMembers({ crewId: crew.id, emails: ["ghost@students.esuhsd.org"], actor: ACTOR }));
    expect(off.message).toMatch(/roster/i);
    expect((await rejection(mockDb.listCrewMembers("cr_nope"))).status).toBe(404);
  });

  it("schedules a practice and shows the next one with its spot in getMyCrews", async () => {
    const crew = await mockDb.createCrew({ kind: "class", classYear: 2028, name: "Sophomore skit", actor: ACTOR });
    await mockDb.addCrewMembers({ crewId: crew.id, emails: [ALEX], actor: ACTOR });
    expect(await mockDb.createCrewPractice({ crewId: crew.id, template, schedule, actor: ACTOR })).toMatchObject({ added: 2 });
    const sessions = await mockDb.listCrewPractices(crew.id);
    expect(sessions.map((s) => s.spot)).toEqual(["Room 803", "Room 803"]);
    const mine = await mockDb.getMyCrews(ALEX);
    expect(mine).toHaveLength(1);
    expect(mine[0].nextPractice?.opportunityId).toBe(sessions[0].opportunityId);
    expect(mine[0].spot).toBe("Room 803");
    expect(await mockDb.getMyCrews(BAILEY)).toEqual([]);
  });

  it("check-in credits hours through the normal path; re-check-in does not double credit", async () => {
    const crew = await mockDb.createCrew({ kind: "class", classYear: 2028, name: "Sophomore skit", actor: ACTOR });
    await mockDb.addCrewMembers({ crewId: crew.id, emails: [ALEX], actor: ACTOR });
    await mockDb.createCrewPractice({ crewId: crew.id, template, schedule, actor: ACTOR });
    const [first] = await mockDb.listCrewPractices(crew.id);
    const su = await mockDb.checkInCrewPractice({ opportunityId: first.opportunityId, studentEmail: ALEX, actor: ALEX });
    expect(su.attended).toBe(true);
    await mockDb.checkInCrewPractice({ opportunityId: first.opportunityId, studentEmail: ALEX, actor: ALEX });
    const entries = (await mockDb.getHours(ALEX)).entries.filter((h) => h.signupId === su.id);
    expect(entries).toHaveLength(1);
    expect(entries[0].hours).toBe(1.5);
  });

  it("refuses check-in from a non-member and on a shift that is not a practice", async () => {
    const crew = await mockDb.createCrew({ kind: "class", classYear: 2028, name: "Sophomore skit", actor: ACTOR });
    await mockDb.addCrewMembers({ crewId: crew.id, emails: [ALEX], actor: ACTOR });
    await mockDb.createCrewPractice({ crewId: crew.id, template, schedule, actor: ACTOR });
    const [first] = await mockDb.listCrewPractices(crew.id);
    expect((await rejection(mockDb.checkInCrewPractice({ opportunityId: first.opportunityId, studentEmail: BAILEY, actor: BAILEY }))).status).toBe(403);
    const [other] = await mockDb.listOpportunities();
    expect((await rejection(mockDb.checkInCrewPractice({ opportunityId: other.id, studentEmail: ALEX, actor: ALEX }))).status).toBe(404);
  });
});

describe("crews (supabase backend error mapping)", () => {
  const fake = createFakeSupabase();
  beforeEach(() => { fake.reset(); setClientForTests(fake.client); });
  afterEach(() => setClientForTests(null));

  it("GZ030 becomes the mock's 404 and GZ009 names the missing students", async () => {
    fake.respondWith((c) => c.table === "add_crew_members"
      ? { error: { code: "GZ030", message: "That crew does not exist." } } : undefined);
    expect((await rejection(supabaseDb.addCrewMembers({ crewId: "c1", emails: [ALEX], actor: ACTOR }))).status).toBe(404);
    fake.respondWith((c) => c.table === "add_crew_members"
      ? { error: { code: "GZ009", message: "Some students are not on the roster.", details: "ghost@students.esuhsd.org" } as never } : undefined);
    const mockErr = await rejection(mockDb.addCrewMembers({ crewId: (await mockDb.createCrew({ kind: "class", classYear: 2028, name: "x", actor: ACTOR })).id, emails: ["ghost@students.esuhsd.org"], actor: ACTOR }));
    const sbErr = await rejection(supabaseDb.addCrewMembers({ crewId: "c1", emails: ["ghost@students.esuhsd.org"], actor: ACTOR }));
    expect(sbErr).toMatchObject({ status: mockErr.status, message: mockErr.message });
  });

  it("check-in for a non-member never reaches signUp", async () => {
    fake.respondWith((c) => {
      if (c.table === "opportunities") return { data: { series_id: "s1" } };
      if (c.table === "crew_practices") return { data: { crew_id: "c1" } };
      if (c.table === "crew_members") return { data: [{ student_email: ALEX }] };
      return undefined;
    });
    expect((await rejection(supabaseDb.checkInCrewPractice({ opportunityId: "o1", studentEmail: BAILEY, actor: BAILEY }))).status).toBe(403);
    expect(fake.calls.some((c) => c.table === "signups")).toBe(false);
  });

  it("createCrewPractice sends the series and shifts as one RPC", async () => {
    fake.respondWith((c) => c.table === "create_crew_practice" ? { data: { series_id: "s1", added: 2 } } : undefined);
    expect(await supabaseDb.createCrewPractice({ crewId: "c1", template, schedule, actor: ACTOR })).toEqual({ seriesId: "s1", added: 2 });
    const call = fake.calls.find((c) => c.table === "create_crew_practice")!;
    const args = call.payload as { p_added: unknown[]; p_series: { location: string } };
    expect(args.p_added).toHaveLength(2);
    expect(args.p_series.location).toBe("Room 803");
  });
});
