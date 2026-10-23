import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { mockDb } from "../mock";
import { generateLtaSlots, LTA_DAYS, LTA_ROTA_ERRORS, nextLtaHorizon, nextLtaSlot, swapRotaWeeks, weekEnd } from "../core/lta-rota";
import { seedMockRoster } from "./seed-roster";

const actor = "advisor@esuhsd.org";
const A = "a.student@students.esuhsd.org";
const B = "b.student@students.esuhsd.org";
// Mondays: Oct 12, 19, 26 and Nov 2 2026.
const W1 = "2026-10-12";
const W2 = "2026-10-19";
const W3 = "2026-10-26";
const W4 = "2026-11-02";

describe("generateLtaSlots (pure)", () => {
  const rota = [
    { weekStart: W1, tableId: "t1" },
    { weekStart: W2, tableId: "t2" },
    { weekStart: W3, tableId: "t1" },
  ];

  it("places each rota week on the first LTA lunch day (Tuesday, odd schedule)", () => {
    expect(LTA_DAYS.map((d) => d.weekday)).toEqual([2, 4]);
    expect(generateLtaSlots(rota, new Set(), W1, W3)).toEqual([
      { tableId: "t1", weekStart: W1, date: "2026-10-13", schedule: "odd" },
      { tableId: "t2", weekStart: W2, date: "2026-10-20", schedule: "odd" },
      { tableId: "t1", weekStart: W3, date: "2026-10-27", schedule: "odd" },
    ]);
  });

  it("skips marked dates: Tuesday off moves to Thursday, both off drops the week", () => {
    const slots = generateLtaSlots(rota, new Set(["2026-10-13", "2026-10-20", "2026-10-22"]), W1, W3);
    expect(slots.map((s) => [s.weekStart, s.date])).toEqual([
      [W1, "2026-10-15"],
      [W3, "2026-10-27"],
    ]);
  });

  it("only returns weeks inside the inclusive range", () => {
    expect(generateLtaSlots(rota, new Set(), W2, W2).map((s) => s.tableId)).toEqual(["t2"]);
  });
});

describe("swapRotaWeeks and nextLtaSlot (pure)", () => {
  it("exchanges the two tables on every rota week, leaves others alone", () => {
    const rota = [
      { weekStart: W1, tableId: "t1" },
      { weekStart: W2, tableId: "t2" },
      { weekStart: W3, tableId: "t3" },
      { weekStart: W4, tableId: "t1" },
    ];
    expect(swapRotaWeeks(rota, "t1", "t2").map((r) => r.tableId)).toEqual(["t2", "t1", "t3", "t2"]);
    expect(swapRotaWeeks(rota, "t1", "t2", W2).map((r) => r.tableId)).toEqual(["t1", "t1", "t3", "t2"]);
  });

  it("nextLtaSlot is the table's first slot on or after today", () => {
    const slots = [
      { tableId: "t1", weekStart: W1, date: "2026-10-13", schedule: "odd" as const },
      { tableId: "t2", weekStart: W2, date: "2026-10-20", schedule: "odd" as const },
      { tableId: "t1", weekStart: W3, date: "2026-10-27", schedule: "odd" as const },
    ];
    expect(nextLtaSlot(slots, "t1", "2026-10-13")?.date).toBe("2026-10-13");
    expect(nextLtaSlot(slots, "t1", "2026-10-14")?.date).toBe("2026-10-27");
    expect(nextLtaSlot(slots, "t1", "2026-10-28")).toBeNull();
    expect(nextLtaSlot(slots, "nope", "2026-10-01")).toBeNull();
  });
});

describe("query bounds (review #325)", () => {
  it("weekEnd closes the week on Sunday so last-week skips are read", () => {
    expect(weekEnd("2026-11-02")).toBe("2026-11-08");
  });
  it("next-LTA horizon is a finite ISO date a year out", () => {
    expect(nextLtaHorizon("2026-11-02")).toBe("2027-11-01");
    expect(weekEnd(nextLtaHorizon("2026-11-02"))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("LTA rota mock backend", () => {
  beforeEach(() => {
    delete (globalThis as { __asbStore?: unknown }).__asbStore;
    seedMockRoster(A, "11111111");
    seedMockRoster(B, "22222222");
  });

  it("sets and clears a table for a week; one table per week; Monday only", async () => {
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    await mockDb.setRotaTable({ weekKey: W1, tableId: t1.id, actor });
    await mockDb.setRotaTable({ weekKey: W1, tableId: t2.id, actor });
    expect(await mockDb.listLtaRota(W1, W2)).toEqual([{ weekStart: W1, tableId: t2.id }]);
    await mockDb.setRotaTable({ weekKey: W1, tableId: null, actor });
    expect(await mockDb.listLtaRota(W1, W2)).toEqual([]);
    await expect(mockDb.setRotaTable({ weekKey: "2026-10-13", tableId: t1.id, actor })).rejects.toMatchObject({ status: 400 });
    await expect(mockDb.setRotaTable({ weekKey: W1, tableId: "nope", actor })).rejects.toMatchObject({ status: 404 });
    await expect(mockDb.setRotaTable({ weekKey: W1, tableId: t1.id, actor: " " })).rejects.toMatchObject({ status: 400 });
  });

  it("marks and unmarks skip dates, weekdays only", async () => {
    await mockDb.setLtaSkipDate({ day: "2026-10-13", skip: true, reason: "Minimum day", actor });
    await mockDb.setLtaSkipDate({ day: "2026-10-13", skip: true, reason: "Changed", actor });
    expect(await mockDb.listLtaSkipDates("2026-10-01", "2026-10-31")).toMatchObject([{ day: "2026-10-13", reason: "Changed", markedBy: actor }]);
    await mockDb.setLtaSkipDate({ day: "2026-10-13", skip: false, actor });
    expect(await mockDb.listLtaSkipDates("2026-10-01", "2026-10-31")).toEqual([]);
    await expect(mockDb.setLtaSkipDate({ day: "2026-10-17", skip: true, actor })).rejects.toMatchObject({ status: 400 });
    await expect(mockDb.setLtaSkipDate({ day: "bad", skip: true, actor })).rejects.toMatchObject({ status: 400 });
  });

  it("listLtaSlots generates from the rota and drops skipped dates", async () => {
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    await mockDb.setRotaTable({ weekKey: W1, tableId: t1.id, actor });
    await mockDb.setRotaTable({ weekKey: W2, tableId: t2.id, actor });
    await mockDb.setLtaSkipDate({ day: "2026-10-20", skip: true, actor });
    await mockDb.setLtaSkipDate({ day: "2026-10-22", skip: true, actor });
    expect(await mockDb.listLtaSlots(W1, W3)).toEqual([{ tableId: t1.id, weekStart: W1, date: "2026-10-13", schedule: "odd" }]);
  });

  it("swapRotaTables exchanges the two tables' weeks atomically", async () => {
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    const t3 = await mockDb.createTable({ name: "Three", actor });
    for (const [w, t] of [[W1, t1], [W2, t2], [W3, t3], [W4, t1]] as const) await mockDb.setRotaTable({ weekKey: w, tableId: t.id, actor });
    await mockDb.swapRotaTables({ tableA: t1.id, tableB: t2.id, actor });
    expect((await mockDb.listLtaRota(W1, W4)).map((r) => r.tableId)).toEqual([t2.id, t1.id, t3.id, t2.id]);
    await mockDb.swapRotaTables({ tableA: t1.id, tableB: t2.id, fromWeek: W3, actor });
    expect((await mockDb.listLtaRota(W1, W4)).map((r) => r.tableId)).toEqual([t2.id, t1.id, t3.id, t1.id]);
    await expect(mockDb.swapRotaTables({ tableA: t1.id, tableB: t1.id, actor })).rejects.toMatchObject({ status: LTA_ROTA_ERRORS.GZ195.status });
    await expect(mockDb.swapRotaTables({ tableA: t1.id, tableB: "nope", actor })).rejects.toMatchObject({ status: 404 });
  });

  it("getNextLtaForMember follows the member's table, skips marked dates", async () => {
    const t1 = await mockDb.createTable({ name: "One", actor });
    const t2 = await mockDb.createTable({ name: "Two", actor });
    await mockDb.addTableMember({ tableId: t1.id, studentEmail: A, actor });
    await mockDb.setRotaTable({ weekKey: W1, tableId: t1.id, actor });
    await mockDb.setRotaTable({ weekKey: W2, tableId: t2.id, actor });
    await mockDb.setRotaTable({ weekKey: W3, tableId: t1.id, actor });
    expect(await mockDb.getNextLtaForMember(B, "2026-10-01")).toBeNull();
    expect((await mockDb.getNextLtaForMember(A.toUpperCase(), "2026-10-01"))?.date).toBe("2026-10-13");
    expect((await mockDb.getNextLtaForMember(A, "2026-10-14"))?.date).toBe("2026-10-27");
    await mockDb.setLtaSkipDate({ day: "2026-10-27", skip: true, actor });
    expect((await mockDb.getNextLtaForMember(A, "2026-10-14"))?.date).toBe("2026-10-29");
    expect(await mockDb.getNextLtaForMember(A, "2026-11-01")).toBeNull();
  });
});

describe("migration 0053 shape", () => {
  const code = readFileSync(resolve(process.cwd(), "supabase/migrations/0053_lta_rota.sql"), "utf8").replace(/^\s*--.*$/gm, "");
  const RPCS = [
    ["set_lta_rota", "date, uuid, text"],
    ["set_lta_skip_date", "date, boolean, text, text"],
    ["swap_lta_rota", "uuid, uuid, date, text"],
  ] as const;

  it("is service-role only behind RLS with a Monday CHECK and one table per week", () => {
    for (const t of ["lta_rota", "lta_skip_dates"]) {
      expect(code).toContain(`alter table public.${t} enable row level security;`);
      expect(code).toContain(`revoke all on public.${t} from public, anon, authenticated;`);
      expect(code).toContain(`grant select, insert, update, delete on public.${t} to service_role;`);
    }
    expect(code).toContain("week_start date primary key");
    expect(code).toContain("check (extract(isodow from week_start) = 1)");
    expect(code).toContain("references public.asb_tables(id) on delete cascade");
    expect(code).toContain("check (extract(isodow from day) between 1 and 5)");
    expect(code).not.toMatch(/\bhours\b/);
  });

  it("three writers are security definer, pinned, audited, service-role only", () => {
    expect(code.match(/security definer\nset search_path = public, pg_catalog\nset statement_timeout = '3s'/g)).toHaveLength(3);
    expect(code.match(/insert into public\.audit_log/g)).toHaveLength(3);
    for (const [name, sig] of RPCS) {
      expect(code).toContain(`create or replace function public.${name}(`);
      expect(code).toContain(`revoke all on function public.${name}(${sig}) from public, anon, authenticated;`);
      expect(code).toContain(`grant execute on function public.${name}(${sig}) to service_role;`);
    }
  });

  it("raises GZ190, GZ191 and GZ195 with the exact LTA_ROTA_ERRORS text", () => {
    for (const [errcode, { message }] of Object.entries(LTA_ROTA_ERRORS)) {
      expect(code).toContain(`raise exception '${message.replace(/'/g, "''")}' using errcode = '${errcode}'`);
    }
  });
});
