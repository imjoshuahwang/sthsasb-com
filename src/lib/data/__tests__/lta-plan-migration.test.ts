import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LTA_PLAN_ERRORS } from "../core/lta-plan";

const sql = readFileSync(resolve(process.cwd(), "supabase/migrations/9999_lta_plan.sql"), "utf8");

describe("LTA plan migration", () => {
  it("stores one plan per table and week, with service-role access and RLS", () => {
    expect(sql).toContain("primary key (table_id, week_start)");
    expect(sql).toContain("references public.asb_tables(id) on delete cascade");
    expect(sql).toContain("check (extract(isodow from week_start) = 1)");
    expect(sql).toContain("alter table public.lta_plans enable row level security;");
    expect(sql).toContain("revoke all on public.lta_plans from public, anon, authenticated;");
    expect(sql).toContain("grant select, insert, update, delete on public.lta_plans to service_role;");
  });

  it("guards writes using membership, rota and the actual LTA date", () => {
    expect(sql).toContain("from public.asb_table_members where table_id = p_table_id and student_email = lower(trim(p_actor))");
    expect(sql).toContain("from public.lta_rota where week_start = p_week_start and table_id = p_table_id");
    expect(sql).toContain("v_day := p_week_start + 1;");
    expect(sql).toContain("v_day := p_week_start + 3;");
    expect(sql).toContain("if p_today >= v_day then");
    expect(sql).toContain("if p_today < v_day then");
    expect(sql).toContain("insert into public.audit_log");
    for (const [code, { message }] of Object.entries(LTA_PLAN_ERRORS)) {
      expect(sql).toContain(`raise exception '${message.replace(/'/g, "''")}' using errcode = '${code}'`);
    }
  });
});
