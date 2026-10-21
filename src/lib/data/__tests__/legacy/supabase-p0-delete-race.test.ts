/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- ported verbatim from plain-node tests (#101); assertions unchanged.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { test } from "vitest";

const enabled = process.env.SUPABASE_LOCAL_CONCURRENCY === "1";
const container = "supabase_db_asb-signup";

function psql(sql) {
  return execFileSync(
    "docker",
    ["exec", "-i", "-u", "postgres", container, "psql", "-v", "ON_ERROR_STOP=1", "-d", "postgres"],
    { encoding: "utf8", input: sql },
  );
}

function psqlAsync(sql) {
  return new Promise((resolve) => {
    const child = spawn("docker", ["exec", "-i", "-u", "postgres", container, "psql", "-v", "ON_ERROR_STOP=1", "-d", "postgres"]);
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    child.on("close", (code) => resolve({ code, output }));
    child.stdin.end(sql);
  });
}

function service(sql) {
  return `set role service_role; ${sql}`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

test("permanent deletion serializes concurrent writers at the account boundary", { skip: !enabled }, async () => {
  execFileSync("docker", ["inspect", container], { stdio: "ignore" });
  psql(`
    create or replace function public.pr29_race_pause() returns trigger language plpgsql as $$
    begin
      if old.email = 'race-target@example.test' then perform pg_sleep(2); end if;
      return old;
    end;
    $$;
    create trigger pr29_race_pause before delete on public.accounts
      for each row execute function public.pr29_race_pause();
    ${service(`
      insert into public.accounts (email, name, password_hash) values
        ('race-target@example.test', 'Race target', 'x'),
        ('race-control@example.test', 'Race control', 'x');
      insert into public.students (email, name) values ('race-target@example.test', 'Race target');
      insert into public.opportunity_events (id, name, created_by) values
        ('20000000-0000-4000-8000-000000000001', 'Race event', 'staff@example.test');
      insert into public.opportunities (id, event_id, title, starts_at, ends_at, capacity, created_by) values
        ('20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Race shift', now(), now() + interval '1 hour', 10, 'staff@example.test');
      insert into public.student_messages (student_email, body, author) values
        ('race-target@example.test', 'pause deletion', 'staff@example.test');
    `)}
  `);

  const firstDelete = psqlAsync(service("select public.permanently_delete_student('race-target@example.test', 'staff@example.test');"));
  await wait(150);
  const secondDelete = psqlAsync(service("select public.permanently_delete_student('race-target@example.test', 'staff@example.test');"));
  await wait(150);

  const controlWrite = await psqlAsync(service("insert into public.students (email, name) values ('race-control@example.test', 'Control profile') on conflict (email) do update set name = excluded.name; insert into public.student_messages (student_email, body, author) values ('race-control@example.test', 'control survives', 'staff@example.test');"));
  assert.equal(controlWrite.code, 0, controlWrite.output);

  const writers = await Promise.all([
    psqlAsync(service("insert into public.students (email, name) values ('race-target@example.test', 'Reappeared') on conflict (email) do update set name = excluded.name;")),
    psqlAsync(service("insert into public.signups (opportunity_id, student_email, student_name) values ('20000000-0000-4000-8000-000000000001', 'race-target@example.test', 'Race target');")),
    psqlAsync(service("insert into public.hours_requests (student_email, student_name, hours, justification) values ('race-target@example.test', 'Race target', 1, 'race');")),
    psqlAsync(service("insert into public.hours_entries (student_email, student_name, hours, source, created_by) values ('race-target@example.test', 'Race target', 1, 'admin_manual', 'staff@example.test');")),
    psqlAsync(service("insert into public.student_messages (student_email, body, author) values ('race-target@example.test', 'late write', 'staff@example.test');")),
  ]);
  const [first, second] = await Promise.all([firstDelete, secondDelete]);

  assert.equal(first.code, 0, first.output);
  assert.notEqual(second.code, 0, second.output);
  assert.match(second.output, /No account found/);
  for (const writer of writers) {
    assert.notEqual(writer.code, 0, writer.output);
    assert.match(writer.output, /violates foreign key constraint/);
  }

  const counts = psql(`
    select
      (select count(*) from public.accounts where email = 'race-target@example.test') || ',' ||
      (select count(*) from public.students where email = 'race-target@example.test') || ',' ||
      (select count(*) from public.signups where student_email = 'race-target@example.test') || ',' ||
      (select count(*) from public.hours_requests where student_email = 'race-target@example.test') || ',' ||
      (select count(*) from public.hours_entries where student_email = 'race-target@example.test') || ',' ||
      (select count(*) from public.student_messages where student_email = 'race-target@example.test') || ',' ||
      (select count(*) from public.students where email = 'race-control@example.test') || ',' ||
      (select count(*) from public.student_messages where student_email = 'race-control@example.test') || ',' ||
      (select count(*) from public.audit_log where action = 'student.permanently_deleted' and entity_id = 'permanently-deleted');
  `).trim();
  assert.match(counts, /0,0,0,0,0,0,1,1,1/);

  psql("drop trigger pr29_race_pause on public.accounts; drop function public.pr29_race_pause();");
});
