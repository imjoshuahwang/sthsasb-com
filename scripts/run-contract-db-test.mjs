import { spawnSync } from "node:child_process";

// Runs the DataAPI contract against a local Supabase (never prod: the test
// file itself refuses non-loopback URLs). Starts the stack if not running.
const root = new URL("..", import.meta.url).pathname;
const sh = (cmd, args, opts = {}) => spawnSync(cmd, args, { cwd: root, encoding: "utf8", ...opts });
let started = false;
let status = sh("supabase", ["status", "-o", "env"]);
if (status.status !== 0) {
  const start = sh("supabase", ["start"], { stdio: "inherit" });
  if (start.status !== 0) process.exit(start.status ?? 1);
  started = true;
  status = sh("supabase", ["status", "-o", "env"]);
}
const env = Object.fromEntries([...status.stdout.matchAll(/^(\w+)="?([^"\n]*)"?$/gm)].map((m) => [m[1], m[2]]));
let code = 1;
try {
  if (!env.API_URL || !env.SERVICE_ROLE_KEY) throw new Error("supabase status missing API_URL/SERVICE_ROLE_KEY");
  const reset = sh("supabase", ["db", "reset"], { stdio: "inherit" });
  if (reset.status !== 0) throw new Error("supabase db reset failed");
  // Local-only BF- roster rows for contract students (see the file).
  const fixture = sh("psql", [env.DB_URL, "-v", "ON_ERROR_STOP=1", "-q", "-f", "supabase/contract-fixture.sql"], { stdio: "inherit" });
  if (fixture.status !== 0) throw new Error("contract fixture failed (needs psql and a local DB_URL)");
  code = sh("npx", ["vitest", "run", "src/lib/data/__tests__/backend-contract.supabase.test.ts"], {
    stdio: "inherit",
    env: { ...process.env, DATA_BACKEND: "supabase", SUPABASE_CONTRACT_DB: "1", NEXT_PUBLIC_SUPABASE_URL: env.API_URL, SUPABASE_SERVICE_ROLE_KEY: env.SERVICE_ROLE_KEY, CONTRACT_DB_URL: env.DB_URL },
  }).status ?? 1;
} catch (e) { console.error(String(e)); }
finally { if (started) sh("supabase", ["stop", "--no-backup"], { stdio: "inherit" }); }
process.exit(code);
