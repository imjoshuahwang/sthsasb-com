import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Catalog-driven guard (#171): every function/table created by migration 0023+
// must follow the ADR 0002 security pattern. Grants are cumulative across files
// (a later create or replace keeps the earlier grants), and revoke/grant loops
// inside DO blocks count. Internal helpers (gz_*) are revoked and never granted.
const INTERNAL_HELPERS = /^gz_/;
// Known gap, merged migrations are not edited: trigger function from 0026/0033 was never
// revoked from public/anon/authenticated. A trigger function cannot be called directly,
// so the risk is low; fix it in a new migration, then delete this entry.
const KNOWN_REVOKE_GAPS = new Set(["enforce_hours_requests_pending_cap()"]);
const FIRST_GUARDED = 23;
const dir = resolve(process.cwd(), "supabase/migrations");
const BAD_ROLES = ["public", "anon", "authenticated"];

function strip(sql: string) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
}

function squash(value: string) {
  return value.replace(/\s+/g, " ").trim().toLowerCase();
}

function splitTop(args: string) {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of args) {
    if (ch === "(") depth++;
    if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur);
  return out;
}

function typeList(types: string[]) {
  return types.map((t) => squash(t).replace(/\s*([(),])\s*/g, "$1")).join(",");
}

function defArgTypes(args: string) {
  return splitTop(args).map((a) => {
    const noDefault = a.split(/\s+default\s+|\s*=\s*/i)[0];
    return noDefault.trim().replace(/^(in|out|inout|variadic)\s+/i, "").replace(/^\S+\s+/, "");
  });
}

// Index of the ")" matching the "(" at `open`, or -1.
function balanced(s: string, open: number) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    if (s[i] === "(") depth++;
    if (s[i] === ")" && --depth === 0) return i;
  }
  return -1;
}

type Fn = { id: string; trigger: boolean; header: string };

function findFunctions(sql: string): Fn[] {
  const out: Fn[] = [];
  const re = /create\s+(?:or\s+replace\s+)?function\s+public\.([a-z_0-9]+)\s*\(/gi;
  for (let m; (m = re.exec(sql)); ) {
    const open = m.index + m[0].length - 1;
    const close = balanced(sql, open);
    const asAt = sql.slice(close).search(/\bas\s+\$/i);
    const header = sql.slice(close + 1, asAt < 0 ? undefined : close + asAt);
    out.push({
      id: `${m[1].toLowerCase()}(${typeList(defArgTypes(sql.slice(open + 1, close)))})`,
      trigger: /returns\s+trigger\b/i.test(header),
      header: squash(header),
    });
  }
  return out;
}

// Parses "public.f(a, b), public.g(c)" into name(types) ids.
function fnRefs(list: string) {
  const refs: string[] = [];
  const re = /(?:public\.)?([a-z_0-9]+)\s*\(/gi;
  for (let m; (m = re.exec(list)); ) {
    const open = m.index + m[0].length - 1;
    const close = balanced(list, open);
    const inner = list.slice(open + 1, close);
    refs.push(`${m[1].toLowerCase()}(${typeList(inner.trim() ? splitTop(inner) : [])})`);
    re.lastIndex = close + 1;
  }
  return refs;
}

function roles(list: string) {
  return squash(list).split(/\s*,\s*/);
}

function collect(clean: string, re: RegExp) {
  const map = new Map<string, Set<string>>();
  for (const m of clean.matchAll(re)) {
    for (const ref of fnRefs(m[1])) {
      const set = map.get(ref) ?? new Set<string>();
      roles(m[2]).forEach((r) => set.add(r));
      map.set(ref, set);
    }
  }
  return map;
}

export function checkMigrationSql(sql: string): string[] {
  const clean = strip(sql);
  const problems: string[] = [];
  const fns = findFunctions(clean);
  const revoked = collect(clean, /revoke\s+[^;]*?\bon\s+function\s+([^;]*?)\s+from\s+([^;]+);/gi);
  const granted = collect(clean, /grant\s+(?:execute|all)[^;]*?\bon\s+function\s+([^;]*?)\s+to\s+([^;]+);/gi);

  // DO-block loops: revoke/grant built with format(); match functions by name.
  for (const m of clean.matchAll(/\bdo\s+\$\$([\s\S]*?)\$\$/gi)) {
    const body = m[1];
    const rev = body.match(/revoke\s+all\s+on\s+function[^']*?\sfrom\s+([a-z_,\s]+)/i);
    const gr = body.match(/grant\s+execute\s+on\s+function[^']*?\sto\s+([a-z_,\s]+)/i);
    for (const fn of fns) {
      const name = fn.id.slice(0, fn.id.indexOf("("));
      if (!new RegExp(`\\b${name}\\b`).test(body)) continue;
      for (const [map, hit] of [[revoked, rev], [granted, gr]] as const) {
        if (!hit) continue;
        const set = map.get(fn.id) ?? new Set<string>();
        roles(hit[1]).forEach((r) => set.add(r));
        map.set(fn.id, set);
      }
    }
  }

  for (const fn of fns) {
    if (!fn.trigger && !/\bsecurity\s+definer\b/.test(fn.header)) problems.push(`${fn.id}: not security definer`);
    if (!/\bset\s+search_path\s*(=|to)\s*(public|private)\s*,\s*pg_(catalog|temp)\b/.test(fn.header)) {
      problems.push(`${fn.id}: search_path is not pinned to public|private plus pg_catalog or pg_temp`);
    }
    const rev = revoked.get(fn.id) ?? new Set<string>();
    for (const r of BAD_ROLES) if (!rev.has(r) && !KNOWN_REVOKE_GAPS.has(fn.id)) problems.push(`${fn.id}: missing revoke from ${r}`);
    const gr = granted.get(fn.id) ?? new Set<string>();
    if (fn.trigger) {
      for (const r of BAD_ROLES) if (gr.has(r)) problems.push(`${fn.id}: trigger function granted to ${r}`);
    } else if (!gr.has("service_role") && !INTERNAL_HELPERS.test(fn.id)) problems.push(`${fn.id}: missing grant execute to service_role`);
  }

  for (const m of clean.matchAll(/create\s+table\s+(?:if\s+not\s+exists\s+)?public\.([a-z_0-9]+)/gi)) {
    const t = m[1].toLowerCase();
    if (!new RegExp(`alter\\s+table\\s+(?:only\\s+)?public\\.${t}\\s+enable\\s+row\\s+level\\s+security`, "i").test(clean)) {
      problems.push(`table ${t}: RLS not enabled`);
    }
    const revoked = [...clean.matchAll(/revoke\s+all[^;]*?\bon\s+(?:table\s+)?([^;]*?)\s+from\s+([^;]+);/gi)]
      .filter((r) => !/^function\b/i.test(r[1]) && new RegExp(`public\\.${t}\\b`, "i").test(r[1]))
      .flatMap((r) => roles(r[2]));
    for (const r of BAD_ROLES) if (!revoked.includes(r)) problems.push(`table ${t}: missing revoke all from ${r}`);
  }
  return problems;
}

const files = readdirSync(dir)
  .filter((f) => /^\d{4}_.*\.sql$/.test(f) && Number(f.slice(0, 4)) >= FIRST_GUARDED)
  .sort();

describe("migration security guard, 0023 and later (ADR 0002)", () => {
  it("every new function and table follows the definer/search_path/revoke/grant/RLS pattern", () => {
    expect(files.length).toBeGreaterThan(10);
    const all = files.map((f) => readFileSync(resolve(dir, f), "utf8")).join("\n");
    expect(checkMigrationSql(all)).toEqual([]);
  });

  it("accepts a compliant function, split revokes, and a trigger function", () => {
    const good = `
      create table public.t (id int);
      alter table public.t enable row level security;
      revoke all on table public.t from public, anon, authenticated;
      create or replace function public.f(p_a text, p_n numeric(5,2) default 1)
      returns void language plpgsql security definer set search_path to public, pg_catalog as $$ begin end $$;
      revoke all on function public.f(text, numeric(5,2)) from public;
      revoke all on function public.f(text, numeric(5,2)) from anon, authenticated;
      grant execute on function public.f(text, numeric(5,2)) to service_role;
      create function public.trg() returns trigger language plpgsql set search_path = public, pg_catalog as $$ begin return new; end $$;
      revoke all on function public.trg() from public, anon, authenticated;
    `;
    expect(checkMigrationSql(good)).toEqual([]);
  });

  it("fails on synthetic bad SQL so the guard cannot pass silently", () => {
    const bad = `
      create table public.t (id int);
      create function public.f(p_a text) returns void language sql as $$ select 1 $$;
      revoke all on function public.f(text) from public;
      grant execute on function public.f(text) to anon;
    `;
    expect(checkMigrationSql(bad)).toEqual(
      expect.arrayContaining([
        "f(text): not security definer",
        "f(text): search_path is not pinned to public|private plus pg_catalog or pg_temp",
        "f(text): missing revoke from anon",
        "f(text): missing revoke from authenticated",
        "f(text): missing grant execute to service_role",
        "table t: RLS not enabled",
        "table t: missing revoke all from anon",
      ]),
    );
    const trig = `create function public.trg() returns trigger language plpgsql set search_path = public, pg_catalog as $$ begin return new; end $$;
      revoke all on function public.trg() from public, anon, authenticated;
      grant execute on function public.trg() to authenticated;`;
    expect(checkMigrationSql(trig)).toEqual(["trg(): trigger function granted to authenticated"]);
  });
});
