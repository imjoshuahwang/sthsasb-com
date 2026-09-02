// The /admin/audit Actor column used to render the raw email an audit row
// stores. These tests cover the half of the fix that is decidable without a
// database or a browser: which actors the roster already answers, which need
// their own query, and what happens to the ones nobody can name.

import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

const resolver = `
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export async function resolve(specifier, context, next) {
  if (specifier === "server-only" || specifier === "client-only") {
    return { url: "data:text/javascript,", shortCircuit: true };
  }
  if (specifier.startsWith(".") && !/\\.[mc]?[jt]sx?$/.test(specifier)) {
    const base = new URL(specifier, context.parentURL).href;
    for (const candidate of [base + ".ts", base + "/index.ts", base + ".tsx"]) {
      try { if (existsSync(fileURLToPath(candidate))) return next(candidate, context); } catch {}
    }
  }
  return next(specifier, context);
}
`;
register("data:text/javascript," + encodeURIComponent(resolver));

const { planActorNames, ACTOR_LOOKUP_CAP } = await import("../src/lib/audit-actors.ts");

const ROSTER = [
  { email: "atran12@students.esuhsd.org", name: "alex tran" },
  { email: "KDacanay@students.esuhsd.org", name: "Kaela Dacanay Pelayo" },
];

test("a student on the roster is named without any extra lookup", () => {
  const { names, lookup } = planActorNames(["atran12@students.esuhsd.org"], ROSTER);
  assert.equal(names["atran12@students.esuhsd.org"], "Alex Tran");
  assert.deepEqual(lookup, [], "the roster read already answered this one");
});

test("casing and stray whitespace on either side still match", () => {
  // Audit actors are written by whatever code path did the thing; the roster
  // comes from a district export. Neither is reliably lowercased.
  const { names, lookup } = planActorNames(["  KDACANAY@students.esuhsd.org "], ROSTER);
  assert.deepEqual(lookup, []);
  assert.equal(names["kdacanay@students.esuhsd.org"], "Kaela Dacanay Pelayo",
    "the full surname, not an initial — this is an admin-only surface");
});

test("repeat actors are looked up once, not once per row", () => {
  const busy = Array.from({ length: 50 }, () => "phamm@esuhsd.org");
  const { lookup } = planActorNames(busy, ROSTER);
  assert.deepEqual(lookup, ["phamm@esuhsd.org"],
    "one query for fifty rows by the same person");
});

test("actors the roster cannot know are handed back for lookup", () => {
  const { names, lookup } = planActorNames(
    ["phamm@esuhsd.org", "gatsby@sthsasb.com", "atran12@students.esuhsd.org"],
    ROSTER,
  );
  assert.deepEqual(Object.keys(names), ["atran12@students.esuhsd.org"]);
  assert.deepEqual(lookup.sort(), ["gatsby@sthsasb.com", "phamm@esuhsd.org"],
    "admins and the bot are not on the student roster");
});

test("the lookup list is capped, and the overflow simply stays as emails", () => {
  const many = Array.from({ length: ACTOR_LOOKUP_CAP + 10 }, (_, i) => `staff${i}@esuhsd.org`);
  const { names, lookup } = planActorNames(many, ROSTER);
  assert.equal(lookup.length, ACTOR_LOOKUP_CAP, "one page cannot fan out unboundedly");
  assert.deepEqual(names, {}, "nothing is named without a source — no guessing from the address");
});

test("an empty or blank actor is dropped rather than queried", () => {
  const { lookup } = planActorNames(["", "   ", "phamm@esuhsd.org"], ROSTER);
  assert.deepEqual(lookup, ["phamm@esuhsd.org"]);
});
