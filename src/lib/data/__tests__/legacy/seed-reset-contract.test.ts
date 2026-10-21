/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import { test } from "vitest";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const seed = readFileSync(new URL("../../../../../supabase/seed.sql", import.meta.url), "utf8");
const config = readFileSync(new URL("../../../../../supabase/config.toml", import.meta.url), "utf8");
const EVENT = "00000000-0000-4000-8000-000000000001";
const SERIES = "00000000-0000-4000-8000-000000000051";
const scheduleDates = ["2026-08-25", "2026-08-26", "2026-08-27"];
const recurring = [
  ["001", "2026-08-25T22:40:00Z", "2026-08-26T00:30:00Z", "2026-08-25"],
  ["002", "2026-08-26T22:40:00Z", "2026-08-27T00:30:00Z", "2026-08-26"],
  ["003", "2026-08-27T22:40:00Z", "2026-08-28T00:30:00Z", "2026-08-27"],
];

test("seed/reset contract supplies deterministic, semantically valid recurring occurrences", () => {
  assert.match(config, /\[db\.seed\][\s\S]*enabled = true[\s\S]*sql_paths = \["\.\/seed\.sql"\]/);
  assert.ok(seed.indexOf("insert into public.opportunity_events") < seed.indexOf("insert into public.opportunities"));
  assert.ok(seed.indexOf("insert into public.opportunity_series") < seed.indexOf("insert into public.opportunities"));
  assert.ok(seed.indexOf("insert into public.accounts") < seed.indexOf("insert into public.students"));
  assert.ok(seed.indexOf("insert into public.accounts") < seed.indexOf("insert into public.signups"));
  assert.match(seed, new RegExp(`'${SERIES}', '${EVENT}'`));
  assert.match(seed, /"kind":"dates","dates":\["2026-08-25","2026-08-26","2026-08-27"\]/);
  assert.match(seed, /\(id, event_id, series_id, title,/);
  for (const [id, startsAt, endsAt, date] of recurring) {
    const row = new RegExp(`00000000-0000-4000-8000-000000000${id}', '${EVENT}', '${SERIES}'[\\s\\S]*?'${startsAt}', '${endsAt}'`);
    assert.match(seed, row);
    assert.equal((Date.parse(endsAt) - Date.parse(startsAt)) / 60_000, 110, `${id} duration`);
    assert.ok(scheduleDates.includes(date), `${id} is in the series schedule`);
  }
  for (const id of ["004", "005", "006", "007"]) {
    assert.match(seed, new RegExp(`00000000-0000-4000-8000-000000000${id}', '00000000-0000-4000-8000-000000000${id}', null`));
  }
  assert.doesNotMatch(seed, /@(?:students\.)?esuhsd\.org|Google Form|real 26-27 roster/);
});
