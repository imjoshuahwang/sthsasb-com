import { execFile } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
const root = new URL("..", import.meta.url).pathname;
const output = `${root}src/lib/data/database.types.ts`;
const cli = process.platform === "win32" ? "supabase.cmd" : "supabase";
const excluded = "gotrue,realtime,storage-api,imgproxy,kong,mailpit,postgrest,postgres-meta,studio,edge-runtime,logflare,vector,supavisor";

export function assertGeneratedTypes(generated, committed) {
  if (generated !== committed) throw new Error("generated database types differ; run npm run schema:generate and commit src/lib/data/database.types.ts");
}

export async function generateSchemaTypes({ check = false } = {}) {
  const workspace = await mkdtemp(join(tmpdir(), "sthsasb-schema-contract-"));
  const port = process.env.SCHEMA_CONTRACT_DB_PORT ?? "61322";
  const run = async (...args) => (await exec(cli, args, { cwd: root, maxBuffer: 20 * 1024 * 1024 })).stdout;
  try {
    await cp(`${root}supabase`, `${workspace}/supabase`, { recursive: true });
    const configPath = `${workspace}/supabase/config.toml`;
    const config = (await readFile(configPath, "utf8"))
      .replace('project_id = "asb-signup"', `project_id = "schema-contract-${process.pid}"`)
      .replace("port = 54321", "port = 61321").replace("port = 54322", `port = ${port}`)
      .replace("shadow_port = 54320", "shadow_port = 61320").replace("port = 54329", "port = 61329")
      .replace("port = 54323", "port = 61323").replace("port = 54324", "port = 61324").replace("port = 54327", "port = 61327")
      .replace("enabled = true\n# Specifies an ordered list of seed files", "enabled = false\n# Specifies an ordered list of seed files");
    await writeFile(configPath, config);
    await run("start", "--workdir", workspace, "--exclude", excluded);
    await run("db", "reset", "--workdir", workspace, "--no-seed");
    const generated = `${(await run("gen", "types", "typescript", "--db-url", `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`, "--schema", "public")).trimEnd()}\n`;
    if (check) {
      if (process.env.SCHEMA_TYPES_OUT) await writeFile(process.env.SCHEMA_TYPES_OUT, generated);
      assertGeneratedTypes(generated, await readFile(output, "utf8"));
      console.log("Generated database types match.");
    } else {
      await writeFile(output, generated);
      console.log("Generated database types written.");
    }
  } finally {
    await exec(cli, ["stop", "--workdir", workspace, "--no-backup"], { cwd: root }).catch(() => {});
    await rm(workspace, { recursive: true, force: true });
  }
}

if (process.argv[1] === new URL(import.meta.url).pathname) await generateSchemaTypes({ check: process.argv.includes("--check") });
