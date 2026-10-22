// Throwaway local Postgres (Homebrew postgres@17, no docker) -> apply every
// migration in order -> run tests/db-integrity.test.mjs -> tear down.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";

const root = new URL("..", import.meta.url).pathname;
const bin = process.env.PG_BIN ?? "/opt/homebrew/opt/postgresql@17/bin";
const dir = mkdtempSync(join(tmpdir(), "gatsby-dbi-"));
const freePort = () => new Promise((res) => { const s = createServer().listen(0, () => { const p = s.address().port; s.close(() => res(p)); }); });
const port = await freePort();
const sh = (cmd, args) => {
  const r = spawnSync(`${bin}/${cmd}`, args, { encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stdout}${r.stderr}`);
  return r;
};
const psql = (file) => sh("psql", ["-h", "127.0.0.1", "-p", String(port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-f", file]);
let code = 1;
try {
  sh("initdb", ["-D", `${dir}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8"]);
  sh("pg_ctl", ["-D", `${dir}/data`, "-o", `-p ${port} -k ${dir} -c max_connections=200 -c fsync=off`, "-l", `${dir}/log`, "-w", "start"]);
  const boot = `${dir}/boot.sql`;
  writeFileSync(boot, `
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema if not exists auth; create schema if not exists extensions;
    create or replace function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
    create or replace function auth.role() returns text language sql stable as $$ select 'anon'::text $$;
    create or replace function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text);
    grant usage on schema public to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
    create extension if not exists pgcrypto;`);
  psql(boot);
  const mdir = join(root, "supabase/migrations");
  const queue = readdirSync(mdir).filter((f) => f.endsWith(".sql")).sort().map((f) => join(mdir, f));
  // Legacy proof: seed pre-0031 data before 0031 runs, so tests can show it survives.
  for (const f of queue) {
    if (/\/0031_/.test(f)) psql(join(root, "tests/db-fixtures/legacy-signups.sql"));
    psql(f);
  }
  // idempotency: re-apply 0029+ a second time
  // (0001-0028 predate the idempotency rule, e.g. 0010 is not re-runnable; 0029+ must be)
  for (const f of queue.filter((p) => /\/(0029|003\d)[_.]/.test(p))) psql(f);
  const url = `postgresql://postgres@127.0.0.1:${port}/postgres`;
  const t = spawnSync("node", ["--test", "tests/db-integrity.test.mjs"], { cwd: root, stdio: "inherit", env: { ...process.env, DB_URL: url } });
  code = t.status ?? 1;
} catch (e) { console.error(e.message); }
finally {
  spawnSync(`${bin}/pg_ctl`, ["-D", `${dir}/data`, "-m", "immediate", "stop"]);
  rmSync(dir, { recursive: true, force: true });
}
process.exit(code);
