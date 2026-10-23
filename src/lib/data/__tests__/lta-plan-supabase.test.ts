import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { supabaseDb, setClientForTests } from "../supabase";
import { createFakeSupabase } from "./fake-supabase";

const fake = createFakeSupabase();
const week = "2026-10-12";
const table = "11111111-1111-4111-8111-111111111111";
const email = "member@students.esuhsd.org";
const plan = { activity: "Lawn Jenga", speakers: "", music: "", games: "", space: "Quad", notes: "" };

beforeEach(() => {
  fake.reset();
  setClientForTests(fake.client);
  fake.respondWith((c) => c.table === "lta_rota" ? { data: [{ week_start: week, table_id: table }] } : undefined);
  fake.respondWith((c) => c.table === "lta_skip_dates" ? { data: [] } : undefined);
  fake.respondWith((c) => c.table === "lta_plans" ? { data: c.filters.some((f) => f.method === "eq")
    ? { table_id: table, week_start: week, plan, recap: null, updated_by: email, updated_at: "2026-10-12T12:00:00Z" }
    : [{ table_id: table, week_start: week, plan, recap: null, updated_by: email, updated_at: "2026-10-12T12:00:00Z" }] } : undefined);
});
afterEach(() => setClientForTests(null));

describe("LTA plan Supabase adapter", () => {
  it("writes through the guarded RPC and reads back the rota date", async () => {
    const saved = await supabaseDb.setLtaPlan({ tableId: table, weekStart: week, actorEmail: email.toUpperCase(), plan, today: week });
    expect(saved).toMatchObject({ tableId: table, ltaDate: "2026-10-13", plan });
    expect(fake.on("set_lta_plan_card")[0].payload).toEqual({
      p_table_id: table, p_week_start: week, p_actor: email, p_kind: "plan", p_today: week, p_plan: plan, p_recap: null,
    });
    expect(fake.on("lta_plans").filter((c) => c.op !== "select")).toEqual([]);
  });
  it("maps the SQL membership refusal to a public 403", async () => {
    fake.respondWith((c) => c.table === "set_lta_plan_card" ? { error: { code: "GZ196", message: "Only a member of that table can do that." } } : undefined);
    await expect(supabaseDb.setLtaPlan({ tableId: table, weekStart: week, actorEmail: "other@students.esuhsd.org", plan, today: week }))
      .rejects.toMatchObject({ status: 403, message: "Only a member of that table can do that." });
  });
  it("lists scheduled slots and flags a missing plan on the day before", async () => {
    fake.respondWith((c) => c.table === "lta_plans" ? { data: [] } : undefined);
    expect(await supabaseDb.listLtaPlans({ from: week, to: "2026-10-18", today: week }))
      .toMatchObject([{ tableId: table, ltaDate: "2026-10-13", plan: null, overdue: true }]);
  });
});
