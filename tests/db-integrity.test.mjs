// Real-concurrency proofs for the signup/attendance RPCs (epic #139, #146/#154/#140).
// Needs a migrated throwaway database: DB_URL=postgresql://... (skips when unset).
// Local: npm run test:db-integrity. Never point this at a real database: it seeds rows.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";

const DB_URL = process.env.DB_URL;
const skip = DB_URL ? false : "DB_URL not set";
const pool = DB_URL ? new pg.Pool({ connectionString: DB_URL, max: 60 }) : null;
const q = (sql, params) => pool.query(sql, params);
const run = Date.now().toString(36) + randomUUID().slice(0, 4);
let eventId;
let seq = 0;

before(async () => {
  if (!pool) return;
  const r = await q("insert into opportunity_events (name, created_by) values ($1, 'test') returning id", [`dbi-${run}`]);
  eventId = r.rows[0].id;
});
after(async () => { if (pool) await pool.end(); });

async function shift({ capacity, startHours = 48, lengthHours = 2, grades = null } = {}) {
  const r = await q(
    `insert into opportunities (title, location, starts_at, ends_at, capacity, hours_value, status, created_by, event_id)
     values ($1, 'Room 803', now() + make_interval(hours => $2), now() + make_interval(hours => $2 + $3), $4, 1.5, 'open', 'test', $5) returning id`,
    [`shift-${run}-${++seq}`, startHours, lengthHours, capacity, eventId],
  );
  if (grades) await q("update opportunities set eligible_grades = $2 where id = $1", [r.rows[0].id, grades]);
  return r.rows[0].id;
}
async function students(n, grade = 10) {
  const emails = [];
  for (let i = 0; i < n; i++) {
    const e = `s${++seq}.${run}@dbi.test`;
    emails.push(e);
    await q("insert into accounts (email, name, password_hash) values ($1, 'Stu Dent', 'x')", [e]);
    await q("insert into roster (email, student_id, first_name, last_name, grade_level, active) values ($1, $2, 'Stu', 'Dent', $3, true)", [e, String(Math.floor(Math.random() * 9e8) + 1e8), grade]);
  }
  return emails;
}
const signup = (opp, email, reqId = randomUUID(), override = false) =>
  q("select signup_atomic($1,$2,false,$3,'tester',$4) as r", [opp, email, reqId, override]).then((x) => x.rows[0].r);
const swap = (opp, email, sourceId) =>
  q("select signup_atomic($1,$2,false,$3,'tester',false,$4) as r", [opp, email, randomUUID(), sourceId]).then((x) => x.rows[0].r);
const settle = (ps) => Promise.allSettled(ps);
const ok = (rs) => rs.filter((r) => r.status === "fulfilled").map((r) => r.value);
const bad = (rs) => rs.filter((r) => r.status === "rejected").map((r) => r.reason);
async function recount(opp) {
  const r = await q(
    `select o.confirmed_count, o.capacity, (select count(*) from signups s where s.opportunity_id = o.id and s.state='active' and s.slot='confirmed')::int as real
     from opportunities o where o.id = $1`, [opp]);
  return r.rows[0];
}

describe("db integrity", { skip }, () => {
  test("swap racing a signup for the last seat preserves capacity and the source on failure", async () => {
    const source = await shift({ capacity: 1, startHours: 120 });
    const target = await shift({ capacity: 1, startHours: 144 });
    const [owner, other] = await students(2);
    const first = await signup(source, owner);
    const results = await settle([swap(target, owner, first.signup.id), signup(target, other)]);
    assert.equal(results[1].status, "fulfilled");
    if (results[0].status === "rejected") assert.equal(results[0].reason.code, "GZ016");
    else assert.equal(results[0].value.slot, "confirmed");
    const active = (await q("select opportunity_id, student_email, slot from signups where student_email = any($1) and state='active'", [[owner, other]])).rows;
    const onTarget = active.filter((r) => r.opportunity_id === target);
    assert.equal(onTarget.filter((r) => r.slot === "confirmed").length, 1);
    assert.equal(active.some((r) => r.opportunity_id === source && r.student_email === owner), results[0].status === "rejected");
    assert.equal((await recount(target)).confirmed_count, 1);
    assert.equal((await recount(source)).confirmed_count, results[0].status === "rejected" ? 1 : 0);
  });

  test("1: capacity 1, 50 students at once -> 1 confirmed, 49 waitlist", async () => {
    const opp = await shift({ capacity: 1 });
    const emails = await students(50);
    const rs = await settle(emails.map((e) => signup(opp, e)));
    assert.deepEqual(bad(rs).map((e) => e.message), []);
    const rows = (await q("select slot, seq from signups where opportunity_id=$1 and state='active' order by seq", [opp])).rows;
    assert.equal(rows.length, 50);
    assert.equal(rows.filter((r) => r.slot === "confirmed").length, 1);
    assert.equal(rows.filter((r) => r.slot === "waitlist").length, 49);
    assert.equal(new Set(rows.map((r) => String(r.seq))).size, 50);
    const c = await recount(opp);
    assert.equal(c.confirmed_count, 1);
    const positions = ok(rs).filter((r) => r.slot === "waitlist").map((r) => r.position).sort((a, b) => a - b);
    assert.deepEqual(positions, Array.from({ length: 49 }, (_, i) => i + 1));
  });

  test("2: capacity 10, 200 students, repeated; confirmed never shows as waitlist", async () => {
    for (let rep = 0; rep < 5; rep++) {
      const opp = await shift({ capacity: 10 });
      const emails = await students(200);
      const rs = await settle(emails.map((e) => signup(opp, e)));
      assert.deepEqual(bad(rs).map((e) => e.message), []);
      const claimed = new Map(ok(rs).map((r) => [r.signup.student_email, r.slot]));
      const rows = (await q("select student_email, slot from signups where opportunity_id=$1 and state='active'", [opp])).rows;
      assert.equal(rows.filter((r) => r.slot === "confirmed").length, 10);
      for (const r of rows) assert.equal(claimed.get(r.student_email), r.slot);
      const c = await recount(opp);
      assert.equal(c.confirmed_count, 10);
      assert.equal(c.real, 10);
    }
  });

  test("3: same student x10 -> one row; same request id replays the same row", async () => {
    const opp = await shift({ capacity: 5 });
    const [e] = await students(1);
    const rs = await settle(Array.from({ length: 10 }, () => signup(opp, e)));
    assert.deepEqual(bad(rs).map((x) => x.message), []);
    assert.equal(new Set(ok(rs).map((r) => r.signup.id)).size, 1);
    assert.equal((await q("select count(*)::int n from signups where opportunity_id=$1", [opp])).rows[0].n, 1);
    const [e2] = await students(1);
    const rid = randomUUID();
    const rs2 = await settle(Array.from({ length: 6 }, () => signup(opp, e2, rid)));
    assert.deepEqual(bad(rs2).map((x) => x.message), []);
    assert.equal(new Set(ok(rs2).map((r) => r.signup.id)).size, 1);
  });

  test("4: same student, two overlapping shifts in parallel -> exactly one wins", async () => {
    const a = await shift({ capacity: 5, startHours: 72, lengthHours: 2 });
    const b = await shift({ capacity: 5, startHours: 73, lengthHours: 2 });
    const [e] = await students(1);
    const rs = await settle([signup(a, e), signup(b, e), signup(a, e), signup(b, e)]);
    const rows = (await q("select 1 from signups where student_email=$1 and state='active'", [e])).rows;
    assert.equal(rows.length, 1);
    for (const err of bad(rs)) assert.ok(["GZ003", "23P01"].includes(err.code), `${err.code} ${err.message}`);
    const f = bad(rs).find((x) => x.code === "GZ003");
    if (f) assert.match(f.message, /already signed up for shift-/);
    // back-to-back shifts coexist
    const c = await shift({ capacity: 5, startHours: 75, lengthHours: 1 });
    await signup(c, e);
  });

  test("5: confirmed cancel racing new signups -> counts true, waitlist head promoted once", async () => {
    const opp = await shift({ capacity: 2 });
    const first = await students(5);
    for (const e of first) await signup(opp, e);
    const rows = (await q("select id, student_email, slot, seq from signups where opportunity_id=$1 order by seq", [opp])).rows;
    const head = rows[2];
    const fresh = await students(5);
    const rs = await settle([
      q("select cancel_signup($1,'tester',true,'test',null) as r", [rows[0].id]),
      ...fresh.map((e) => signup(opp, e)),
    ]);
    assert.deepEqual(bad(rs).map((x) => x.message), []);
    const c = await recount(opp);
    assert.equal(c.confirmed_count, c.real);
    assert.equal(c.confirmed_count, 2);
    const promoted = (await q("select id from signups where opportunity_id=$1 and promoted_at is not null", [opp])).rows;
    assert.deepEqual(promoted.map((p) => p.id), [head.id]);
    // cancelling again is a no-op, not a second promotion
    const again = (await q("select cancel_signup($1,'tester',true,'test',null) as r", [rows[0].id])).rows[0].r;
    assert.equal(again.noop, true);
    assert.equal((await q("select count(*)::int n from signups where opportunity_id=$1 and promoted_at is not null", [opp])).rows[0].n, 1);
  });

  test("6: two staff set_attendance_bulk in parallel -> one live hours row per signup; waitlist refused", async () => {
    const opp = await shift({ capacity: 3 });
    const emails = await students(5);
    for (const e of emails) await signup(opp, e);
    const ids = (await q("select id, slot from signups where opportunity_id=$1 order by seq", [opp])).rows;
    const confirmed = ids.filter((r) => r.slot === "confirmed");
    const marks = JSON.stringify(confirmed.map((r) => ({ signup_id: r.id, attended: true, future_token: "ignored" })));
    const rs = await settle(Array.from({ length: 4 }, () => q("select set_attendance_bulk($1,$2::jsonb,'tester',$3)", [opp, marks, randomUUID()])));
    assert.deepEqual(bad(rs).map((x) => x.message), []);
    const live = (await q("select signup_id, count(*)::int n from hours_entries where opportunity_id=$1 and voided_at is null group by 1", [opp])).rows;
    assert.equal(live.length, 3);
    for (const l of live) assert.equal(l.n, 1);
    // same batch id twice -> idempotent
    const bid = randomUUID();
    await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3)", [opp, marks, bid]);
    await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3)", [opp, marks, bid]);
    assert.equal((await q("select count(*)::int n from hours_batches where id=$1", [bid])).rows[0].n, 1);
    // waitlisted: GZ005 via bulk, and via the 0023 wrapper
    const wl = ids.find((r) => r.slot === "waitlist");
    await assert.rejects(q("select set_attendance_bulk($1,$2::jsonb,'tester',$3)", [opp, JSON.stringify([{ signup_id: wl.id, attended: true }]), randomUUID()]), { code: "GZ005" });
    await assert.rejects(q("select set_attendance_atomic($1,true,'tester')", [wl.id]), { code: "GZ005" });
    // absent voids, never deletes
    await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3)", [opp, JSON.stringify([{ signup_id: confirmed[0].id, attended: false }]), randomUUID()]);
    const v = (await q("select voided_at, void_reason from hours_entries where signup_id=$1", [confirmed[0].id])).rows;
    assert.equal(v.length, 1);
    assert.ok(v[0].voided_at);
    // wrapper keeps working: mark present again, then absent
    await q("select set_attendance_atomic($1,true,'tester')", [confirmed[0].id]);
    assert.equal((await q("select count(*)::int n from hours_entries where signup_id=$1 and voided_at is null", [confirmed[0].id])).rows[0].n, 1);
  });

  test("guards: capacity below confirmed refused (GZ006); raw overfill fails the CHECK; eligibility; closed; unknown student", async () => {
    const opp = await shift({ capacity: 3 });
    const emails = await students(3);
    for (const e of emails) await signup(opp, e);
    await assert.rejects(q("update opportunities set capacity=1 where id=$1", [opp]), { code: "GZ006", message: /3 people are confirmed\. Remove someone before lowering the spots to 1\./ });
    await q("update opportunities set capacity=4 where id=$1", [opp]);
    await assert.rejects(q("update opportunities set confirmed_count = 9 where id=$1", [opp]), { code: "23514" });
    const extra = await students(5);
    await assert.rejects(
      q(`insert into signups (opportunity_id, student_email, student_name, state, slot, shift_range, overlap_exempt)
         select $1, e, 'x', 'active', 'confirmed', o.shift_range, true from opportunities o, unnest($2::text[]) e where o.id=$1`, [opp, extra]),
      { code: "23514" },
    );
    const gated = await shift({ capacity: 5, grades: [11, 12] });
    const [fresh] = await students(1, 9);
    await assert.rejects(signup(gated, fresh), { code: "GZ002", message: /grades 11-12/ });
    await signup(gated, fresh, randomUUID(), true);
    const closed = await shift({ capacity: 5 });
    await q("update opportunities set status='closed' where id=$1", [closed]);
    const [s2] = await students(1);
    await assert.rejects(signup(closed, s2), { code: "GZ001" });
    await assert.rejects(signup(await shift({ capacity: 2 }), "nobody@dbi.test"), { code: "GZ009" });
  });

  test("replay after the shift started returns the original result; cancel noop checks owner first", async () => {
    const opp = await shift({ capacity: 2 });
    const [a, b] = await students(2);
    const req = randomUUID();
    const first = await signup(opp, a, req);
    await q("update opportunities set starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour' where id=$1", [opp]);
    const replay = await signup(opp, a, req);
    assert.equal(replay.signup.id, first.signup.id);
    const again = await signup(opp, a);
    assert.equal(again.signup.id, first.signup.id);
    await assert.rejects(signup(opp, b), { code: "GZ001" });
    const opp2 = await shift({ capacity: 2 });
    const sa = await signup(opp2, a);
    await q("select cancel_signup($1,$2,false,null,null)", [sa.signup.id, a]);
    await assert.rejects(q("select cancel_signup($1,$2,false,null,null)", [sa.signup.id, b]), { code: "GZ009" });
    const noop = (await q("select cancel_signup($1,$2,false,null,null) as r", [sa.signup.id, a])).rows[0].r;
    assert.equal(noop.noop, true);
  });

  test("cancel rules: student cutoff GZ004, staff walk-in on full shift raises capacity", async () => {
    const opp = await shift({ capacity: 1 });
    const [a, b] = await students(2);
    const sa = await signup(opp, a);
    await signup(opp, b);
    const walk = await students(1);
    const w = await signup(opp, walk[0], randomUUID(), true);
    assert.equal(w.slot, "confirmed");
    assert.equal((await recount(opp)).capacity, 2);
    assert.equal((await recount(opp)).confirmed_count, 2);
    await q("update opportunities set starts_at = now() - interval '1 hour', ends_at = now() + interval '1 hour' where id=$1", [opp]);
    await assert.rejects(q("select cancel_signup($1,$2,false,null,null)", [sa.signup.id, a]), { code: "GZ004" });
  });

  test("legacy fixture: 0031 keeps attended marks confirmed, raises capacity, waitlists only the unmarked overflow", async () => {
    const L = "00000000-0000-4000-8000-0000000000a1";
    const rows = (await q("select student_email, slot, attended, state from signups where opportunity_id=$1 order by created_at", [L])).rows;
    assert.deepEqual(rows.map((r) => [r.slot, r.attended]), [["confirmed", null], ["confirmed", true], ["confirmed", false], ["waitlist", null]]);
    assert.ok(rows.every((r) => r.state === "active"));
    const o = (await q("select capacity, confirmed_count from opportunities where id=$1", [L])).rows[0];
    assert.deepEqual([o.capacity, o.confirmed_count], [3, 3]);
    assert.equal((await q("select check_confirmed_counts() as n")).rows[0].n, 0);
    // the attended-confirmed CHECK is gone: legacy marks can be cleared or set freely on confirmed rows
    const s2 = "00000000-0000-4000-8000-000000000102";
    await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3)", [L, JSON.stringify([{ signup_id: s2, attended: true }]), randomUUID()]);
    assert.equal((await q("select count(*)::int n from hours_entries where signup_id=$1 and voided_at is null", [s2])).rows[0].n, 1);
  });

  test("absent on a waitlisted or cancelled signup is a no-op; entry_count counts only inserted rows", async () => {
    const opp = await shift({ capacity: 1 });
    const [a, b, c] = await students(3);
    const sa = await signup(opp, a);
    const sb = await signup(opp, b);
    const sc = await signup(opp, c);
    assert.equal(sb.slot, "waitlist");
    await q("select cancel_signup($1,$2,true,null,null)", [sc.signup.id, "tester"]);
    const absent = JSON.stringify([{ signup_id: sb.signup.id, attended: false }, { signup_id: sc.signup.id, attended: false }]);
    const r = (await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3) as r", [opp, absent, randomUUID()])).rows[0].r;
    assert.equal(r.entry_count, 0);
    await q("select set_attendance_atomic($1,false,'tester')", [sb.signup.id]);
    assert.equal((await q("select attended from signups where id=$1", [sb.signup.id])).rows[0].attended, null);
    const present = JSON.stringify([{ signup_id: sa.signup.id, attended: true }]);
    const first = (await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3) as r", [opp, present, randomUUID()])).rows[0].r;
    assert.equal(first.entry_count, 1);
    // already marked present with a live row: nothing inserted, nothing counted
    const again = (await q("select set_attendance_bulk($1,$2::jsonb,'tester',$3) as r", [opp, present, randomUUID()])).rows[0].r;
    assert.equal(again.entry_count, 0);
  });

  test("replay by request id never returns another student's signup", async () => {
    const opp = await shift({ capacity: 5 });
    const opp2 = await shift({ capacity: 5 });
    const [a, b] = await students(2);
    const req = randomUUID();
    await signup(opp, a, req);
    await assert.rejects(signup(opp, b, req), { code: "GZ011" });
    await assert.rejects(signup(opp2, a, req), { code: "GZ011" });
    assert.equal((await q("select count(*)::int n from signups where student_email=$1", [b])).rows[0].n, 0);
  });

  test("triage wrapper keeps the 0033 hoursreq branch (request_id credit) and routes att through bulk", async () => {
    const [e] = await students(1);
    const rq = (await q("insert into hours_requests (student_email, student_name, hours, justification) values ($1,'Stu Dent',2,'dbi') returning id", [e])).rows[0].id;
    const res = (await q("select resolve_triage_credit_decision($1,'yes','tester',$2) as r", [`hoursreq:${rq}`, `sess-${run}`])).rows[0].r;
    assert.equal(res.ok, true);
    const h = (await q("select source, request_id from hours_entries where request_id=$1", [rq])).rows;
    assert.deepEqual(h.map((x) => x.source), ["request"]);
    const opp = await shift({ capacity: 1 });
    const [a, b] = await students(2);
    await signup(opp, a);
    const wl = await signup(opp, b);
    const no = (await q("select resolve_triage_credit_decision($1,'no','tester',$2) as r", [`att:${wl.signup.id}`, `sess-${run}`])).rows[0].r;
    assert.equal(no.ok, true);
    await assert.rejects(q("select resolve_triage_credit_decision($1,'yes','tester',$2)", [`att:${wl.signup.id}`, `sess-${run}`]), { code: "GZ005" });
  });

  test("catalog: new functions are SECURITY DEFINER, pinned search_path, service_role only; counts match recount", async () => {
    const names = ["signup_atomic", "cancel_signup", "set_attendance_bulk", "set_attendance_atomic", "resolve_triage_credit_decision"];
    const r = await q(
      `select p.proname, p.prosecdef, p.proconfig, p.oid::regprocedure::text sig,
         has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') auth,
         has_function_privilege('service_role', p.oid, 'execute') svc, pg_get_userbyid(p.proowner) owner
       from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname = any($1)`, [names]);
    for (const n of names) assert.ok(r.rows.some((x) => x.proname === n), `${n} missing`);
    for (const f of r.rows) {
      assert.equal(f.prosecdef, true, f.sig);
      assert.ok((f.proconfig ?? []).some((c) => /^search_path=public, pg_catalog$/.test(c)), `${f.sig} search_path`);
      assert.equal(f.anon, false, f.sig);
      assert.equal(f.auth, false, f.sig);
      assert.equal(f.svc, true, f.sig);
    }
    for (const f of r.rows.filter((x) => ["signup_atomic", "cancel_signup", "set_attendance_bulk"].includes(x.proname)))
      assert.ok((f.proconfig ?? []).some((c) => c === "statement_timeout=3s"), `${f.sig} statement_timeout`);
    const bad = await q(
      `select o.id, o.confirmed_count, count(s.*)::int real from opportunities o
       left join signups s on s.opportunity_id=o.id and s.state='active' and s.slot='confirmed' group by o.id having o.confirmed_count <> count(s.*)`);
    assert.deepEqual(bad.rows, []);
    const chk = await q("select check_confirmed_counts() as n");
    assert.equal(chk.rows[0].n, 0);
  });
});
