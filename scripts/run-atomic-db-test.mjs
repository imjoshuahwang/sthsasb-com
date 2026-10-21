import { spawn } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const project = `atomic-proof-${process.pid}`;
const container = `supabase_db_${project}`;
const workspace = await mkdtemp(join(tmpdir(), "sthsasb-atomic-proof-"));
const port = 62000 + (process.pid % 300);
const timeout = 120_000;
let cleaned = false;
function exec(command, args, { cwd = root, input, env, timeoutMs = timeout } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, stdio: [input === undefined ? "ignore" : "pipe", "pipe", "pipe"] });
    let stdout = "", stderr = "", timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGTERM"); setTimeout(() => child.kill("SIGKILL"), 2_000).unref(); }, timeoutMs);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0 && !timedOut) resolve({ stdout, stderr });
      else reject(new Error(`${command} ${args.join(" ")} failed${timedOut ? ` after ${timeoutMs}ms` : ""} (${signal ?? code}): ${stdout}${stderr}`));
    });
    if (input !== undefined) child.stdin.end(input);
  });
}
const run = (...args) => exec("supabase", args, { cwd: root });
async function cleanup() {
  if (cleaned) return;
  cleaned = true;
  await run("stop", "--workdir", workspace, "--no-backup").catch(() => {});
  await rm(workspace, { recursive: true, force: true });
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.once(signal, () => cleanup().finally(() => process.exit(128)));
try {
  await cp(`${root}supabase`, `${workspace}/supabase`, { recursive: true });
  const configPath = `${workspace}/supabase/config.toml`;
  const config = (await readFile(configPath, "utf8"))
    .replace('project_id = "asb-signup"', `project_id = "${project}"`)
    .replace("port = 54321", `port = ${port + 1}`).replace("port = 54322", `port = ${port + 2}`)
    .replace("shadow_port = 54320", `shadow_port = ${port + 3}`).replace("port = 54329", `port = ${port + 4}`)
    .replace("port = 54323", `port = ${port + 5}`).replace("port = 54324", `port = ${port + 6}`).replace("port = 54327", `port = ${port + 7}`);
  await writeFile(configPath, config);
  process.stdout.write(`[atomic] start ${project}\n`);
  await run("start", "--workdir", workspace, "--exclude", "gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor");
  await run("db", "reset", "--workdir", workspace);
  process.stdout.write("[atomic] raw 0023 rerun\n");
  await exec("docker", ["exec", "-i", "-u", "postgres", container, "psql", "-v", "ON_ERROR_STOP=1", "-d", "postgres"], { input: await readFile(`${workspace}/supabase/migrations/0023_transactional_operational_writes.sql`) });
  process.stdout.write("[atomic] node matrix\n");
  const test = await exec("npx", ["vitest", "run", "src/lib/data/__tests__/legacy/supabase-atomic-staff-writes.test.ts"], { env: { ...process.env, SUPABASE_LOCAL_ATOMIC_WRITES: "1", SUPABASE_ATOMIC_PROJECT: project, SUPABASE_ATOMIC_CONTAINER: container } });
  process.stdout.write(test.stdout);
} finally { await cleanup(); }
