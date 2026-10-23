import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";

const raw = await readFile("supabase/migrations/0048_practice_crews.sql", "utf8");
const sql = raw.replace(/--.*$/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
const fn = (name: string) => sql.match(new RegExp(`create or replace function public\\.${name}\\(.*?end;? ?\\$\\$;`))?.[0] ?? "";

describe("0048 practice crews migration (#179)", () => {
  it("is one transaction with a rollback note", () => {
    expect(raw).toMatch(/rollback/i);
    expect(sql).toMatch(/^begin;/);
    expect(sql).toMatch(/commit; ?$/);
  });

  it.each(["crews", "crew_members", "crew_practices"])("creates %s behind RLS, service_role only", (t) => {
    expect(sql).toContain(`create table if not exists public.${t} (`);
    expect(sql).toContain(`alter table public.${t} enable row level security;`);
    expect(sql).toContain(`revoke all on public.${t} from public, anon, authenticated;`);
    expect(sql).toContain(`grant select, insert, update, delete on public.${t} to service_role;`);
  });

  it("links members to the roster and practices to a series and an event", () => {
    expect(sql).toContain("kind text not null check (kind in ('class', 'club'))");
    expect(sql).toContain("event_id uuid not null references public.opportunity_events (id) on delete restrict");
    expect(sql).toContain("student_email text not null references public.roster (email) on update cascade on delete restrict");
    expect(sql).toContain("primary key (crew_id, student_email)");
    expect(sql).toContain("series_id uuid not null unique references public.opportunity_series (id) on delete restrict");
  });

  it.each(["create_crew", "add_crew_members", "remove_crew_members", "create_crew_practice"])(
    "%s is security definer, sets the actor, writes audit_log and is service_role only", (name) => {
      const f = fn(name);
      expect(f).toContain("security definer");
      expect(f).toContain("set_config('gatsby.actor', p_actor, true)");
      expect(f).toContain("insert into public.audit_log");
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${name}\\(.*?\\) from public, anon, authenticated;`));
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${name}\\(.*?\\) to service_role;`));
    });

  it("refuses unknown crews and off-roster students with the catalog codes", () => {
    expect(fn("add_crew_members")).toContain("gz030");
    expect(fn("add_crew_members")).toContain("gz009");
    expect(fn("create_crew_practice")).toContain("gz030");
  });

  it("a practice is a series plus shifts in one call", () => {
    const f = fn("create_crew_practice");
    expect(f).toContain("insert into public.opportunity_series");
    expect(f).toContain("jsonb_to_recordset(p_added)");
    expect(f).toContain("insert into public.crew_practices");
  });
});
