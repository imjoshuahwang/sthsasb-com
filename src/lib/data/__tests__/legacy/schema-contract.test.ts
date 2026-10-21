/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "vitest";
import { checkSchemaContract, extractApplicationContract, extractSupabaseCalls, loadContract } from "../../../../../scripts/check-schema-contract.mjs";
import { assertGeneratedTypes } from "../../../../../scripts/generate-schema-types.mjs";

const contract = await loadContract();
const source = await readFile(contract.applicationSource, "utf8");
const databaseContractSource = await readFile("src/lib/data/database-contract.ts", "utf8");
const fixtureRead = (replacement) => async (path, ...args) => path.endsWith(contract.applicationSource) ? replacement : readFile(path, ...args);

test("schema contract matches migrations, generated client typing, and data-layer relations", async () => {
  assert.deepEqual(await checkSchemaContract(contract), []);
});

test("AST extraction recognizes single quotes, double quotes, and static templates", () => {
  assert.deepEqual(extractSupabaseCalls("client().from('single'); client().from(\"double\"); client().rpc(`template`)").relations, ["double", "single"]);
  assert.deepEqual(extractSupabaseCalls("client().from('single'); client().from(\"double\"); client().rpc(`template`)").rpcs, ["template"]);
});


test("the generated-type-bound manifest is the only relation/RPC authority", () => {
  const manifest = extractApplicationContract(databaseContractSource);
  assert.deepEqual(manifest.relations, contract.applicationRelations);
  assert.deepEqual(manifest.rpcs, contract.applicationRpcs);
});

test("schema contract rejects actual single-quoted application drift and dynamic calls", async () => {
  const singleQuoteFailures = await checkSchemaContract(contract, { read: fixtureRead(`${source}\nclient().from('schema_contract_single_quote_probe')\n`) });
  assert.match(singleQuoteFailures.join("\n"), /application relations differ/);
  const oneSidedStudentProfilesFailures = await checkSchemaContract(contract, { read: fixtureRead(`${source}\nclient().from("student_profiles")\n`) });
  assert.match(oneSidedStudentProfilesFailures.join("\n"), /application relations differ from src\/lib\/data\/database-contract.ts/);
  const dynamicFailures = await checkSchemaContract(contract, { read: fixtureRead(`${source}\nclient().from(tableName)\n`) });
  assert.match(dynamicFailures.join("\n"), /from requires a static string/);
});

test("schema contract rejects a migration grant drift with its file and required grant", async () => {
  const grant = "grant execute on function public.permanently_delete_student(text, text) to service_role";
  const failures = await checkSchemaContract(contract, { read: async (path, ...args) => path.endsWith("0021_permanently_delete_student.sql") ? (await readFile(path, ...args)).replace(grant, grant.replace("service_role", "authenticated")) : readFile(path, ...args) });
  assert.match(failures.join("\n"), /0021_permanently_delete_student.sql.*service_role/);
});

test("atomic disposable database harness remains opt-in and discoverable", async () => {
  const harness = await readFile("src/lib/data/__tests__/legacy/supabase-atomic-staff-writes.test.ts", "utf8");
  const manifest = await readFile("package.json", "utf8");
  assert.match(harness, /SUPABASE_LOCAL_ATOMIC_WRITES/);
  assert.match(harness, /atomic_fault/);
  assert.match(manifest, /test:atomic-db/);
});

test("generated-artifact policy rejects deterministic output drift", () => {
  assert.throws(() => assertGeneratedTypes("generated", "committed"), /run npm run schema:generate/);
});

test("storage hardening migration is additive, idempotent, and closes public write and leak paths", async () => {
  const sql = (await readFile("supabase/migrations/0025_storage_hardening.sql", "utf8")).replace(/--.*$/gm, "").toLowerCase();
  assert.doesNotMatch(sql, /\bdrop\s+(table|column|view|index|schema|function)\b|\btruncate\b|\bdelete\s+from\b|\balter\s+column\b|\bupdate\s+public\./);
  for (const statement of sql.match(/create\s+(unique\s+)?index\b[^;]*/g) ?? []) assert.match(statement, /index if not exists/);
  for (const statement of sql.match(/create policy\s+\w+/g) ?? []) assert.ok(sql.includes(`drop policy if exists ${statement.split(/\s+/)[2]}`), `${statement} must be preceded by drop policy if exists`);
  assert.match(sql, /add constraint opportunities_ends_after_starts_check[^;]*not valid/);
  assert.doesNotMatch(sql, /grant[^;]*leaderboard_totals[^;]*\b(anon|authenticated)\b/);
  assert.doesNotMatch(sql, /create policy[^;]*for (insert|update|delete)/);
  assert.equal((sql.match(/auth\.jwt\(\)/g) ?? []).length, (sql.match(/\(select auth\.jwt\(\)/g) ?? []).length, "auth.jwt() must be wrapped in (select ...) for InitPlan caching");
});
