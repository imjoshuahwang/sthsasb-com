import Link from "next/link";
import { format, formatDistanceToNowStrict } from "date-fns";
import { ArrowRight, CircleCheckBig, FileWarning, KeyRound, MessageSquare, ShieldAlert, SquareCheck } from "lucide-react";
import { Wide, PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { ActivityHeatmap, type HeatDay } from "@/components/admin/dashboard/activity-heatmap";
import { HoursDistribution } from "@/components/admin/dashboard/hours-distribution";
import { SpotsBadge } from "@/components/cards/spots-badge";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { auditCategory, AUDIT_CATEGORIES } from "@/lib/audit";
import { buildClubStandings, requestsAtRisk } from "@/lib/clubs";
import { db, displayName } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { getSession } from "@/lib/auth";
import { currentSemester, formatHours, roundUpHours } from "@/lib/hours";

/**
 * The ASB dashboard. Deliberately wide and deliberately dense: this is the
 * screen Mr. Pham leaves open, and every empty inch of it is an inch he has to
 * scroll past to find the one number he came for.
 *
 * Order is by urgency, not by category — what needs a decision today, then the
 * standing numbers, then the shape of the semester.
 */
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

export default async function AdminDashboardPage() {
  const session = await getSession();
  const nowIso = new Date().toISOString();
  const semester = currentSemester(nowIso);
  const today = nowIso.slice(0, 10);

  const [opportunities, students, auditEvents, clubForms] = await Promise.all([
    db.listOpportunities({ includeHidden: true }),
    db.listStudents(),
    db.listAudit(200),
    db.listClubForms(),
  ]);

  // One roster, not two. The hours totals and the head-count have to come from
  // the same list of students or the page contradicts itself — "0 of 40 have
  // hours" under "3021 hours awarded", which is what happens when the
  // head-count comes from the ops demo roster and the totals come from the
  // real one.
  const roster = students;
  const hoursByEmail = new Map(students.map((s) => [s.email, s.totalHours]));
  const withHours = roster.filter((s) => (hoursByEmail.get(s.email) ?? 0) > 0);
  const zeroHours = roster.filter((s) => (hoursByEmail.get(s.email) ?? 0) <= 0);
  const totalHours = roundUpHours(students.reduce((sum, s) => sum + s.totalHours, 0));

  // Every signup across every opportunity, once — the counts below all derive
  // from this rather than re-querying per tile.
  const allSignups = (
    await Promise.all(
      opportunities.map(async (o) => (await db.listSignups(o.id)).map((s) => ({ ...s, opportunity: o }))),
    )
  ).flat();

  // Server Component, rendered fresh per request, so the clock can't go stale.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  const needsVerifying = allSignups.filter(
    (s) => s.attended === null && new Date(s.opportunity.endsAt).getTime() < now,
  );
  const todayUnverified = needsVerifying.filter((s) => s.opportunity.startsAt.slice(0, 10) === today);

  const pendingResets = ops.listResets().filter((r) => r.status === "pending");
  const openTasks = ops.listTasks().filter((t) => t.status !== "done");
  const awaitingAnswer = openTasks.filter((t) => t.status === "offered");
  const paperwork = ops.listPaperwork();
  const tabled = paperwork.filter((p) => p.status === "tabled");
  // Requests still waiting on a meeting whose club has no approved activation.
  // Every one of these is a table that hasn't happened yet and still can be
  // avoided — which is the only reason this is in the decisions row.
  const atRisk = requestsAtRisk(buildClubStandings(paperwork, clubForms));
  const atRiskAmount = atRisk.reduce((sum, r) => sum + (r.item.amount ?? 0), 0);
  const dmGroups = ops.listGroups().filter((gr) => gr.kind === "dm");
  const studentMessages = dmGroups.flatMap((gr) => ops.listMessages(gr.id)).filter((m) => m.authorEmail !== session?.email);
  const staffLoginAlerts = ops.listStaffLoginAlerts();

  const upcoming = opportunities
    .filter((o) => new Date(o.startsAt).getTime() >= now && (o.status === "open" || o.status === "scheduled"))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 6);

  const drafts = opportunities.filter((o) => o.status === "draft");
  const waitlisted = allSignups.filter((s) => s.slot === "waitlist" && s.state === "active");

  // 12 weeks of signup activity, Sunday-aligned so the grid reads like a calendar.
  const heat: HeatDay[] = buildHeatDays(allSignups.map((s) => s.createdAt), 84);

  const buckets = [
    { label: "0h", count: zeroHours.length },
    { label: "1–4h", count: bucketCount(roster, hoursByEmail, 1, 4) },
    { label: "5–9h", count: bucketCount(roster, hoursByEmail, 5, 9) },
    { label: "10–24h", count: bucketCount(roster, hoursByEmail, 10, 24) },
    { label: "25h+", count: bucketCount(roster, hoursByEmail, 25, Infinity) },
  ];

  const topFive = students.filter((s) => s.totalHours > 0).slice(0, 5);
  const auditCounts = AUDIT_CATEGORIES.map((cat) => ({
    ...cat,
    count: auditEvents.filter((e) => auditCategory(e.action) === cat.id).length,
  })).filter((c) => c.count > 0);

  const inbox = [
    todayUnverified.length && {
      icon: CircleCheckBig,
      label: `${todayUnverified.length} student${todayUnverified.length === 1 ? "" : "s"} from today still unverified`,
      detail: "Nobody gets hours until you check them off.",
      href: "/admin/today",
      cta: "Verify now",
    },
    pendingResets.length && {
      icon: KeyRound,
      label: `${pendingResets.length} password reset${pendingResets.length === 1 ? "" : "s"} waiting`,
      detail: pendingResets.map((r) => r.studentName).slice(0, 3).join(", "),
      href: "/admin/resets",
      cta: "Review",
    },
    awaitingAnswer.length && {
      icon: SquareCheck,
      label: `${awaitingAnswer.length} delegated task${awaitingAnswer.length === 1 ? "" : "s"} with no answer yet`,
      detail: awaitingAnswer.map((t) => t.title).slice(0, 2).join(" · "),
      href: "/admin/tasks",
      cta: "Chase",
    },
    atRisk.length && {
      icon: FileWarning,
      label: `${atRisk.length} pending request${atRisk.length === 1 ? "" : "s"} will be tabled — no club activation on file`,
      detail: `${[...new Set(atRisk.map((r) => r.standing.club))].slice(0, 3).join(", ")}${atRiskAmount ? ` · ${usd.format(atRiskAmount)} on hold` : ""}`,
      href: "/admin/paperwork?blocked=1",
      cta: "See which",
    },
    studentMessages.length && {
      icon: MessageSquare,
      label: `${studentMessages.length} message${studentMessages.length === 1 ? "" : "s"} from students`,
      detail: studentMessages[studentMessages.length - 1]?.body.slice(0, 70) ?? "",
      href: "/admin/messages",
      cta: "Open",
    },
    staffLoginAlerts.length && {
      icon: ShieldAlert,
      label: `Repeated failed staff logins — ${staffLoginAlerts[0].email}, ${staffLoginAlerts[0].attempts} attempts`,
      detail: "A staff account was locked after repeated password guesses.",
      href: "/admin/audit",
      cta: "Review",
    },
  ].filter(Boolean) as { icon: typeof CircleCheckBig; label: string; detail: string; href: string; cta: string }[];

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="ASB Dashboard"
        subtitle={`${format(new Date(), "EEEE, MMMM d")} · ${semester.label} · ${roster.length} students on the roster`}
      />

      {/* What needs a decision today. First, because everything below it is
          reference material and this is the part with a deadline. */}
      {inbox.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h2 className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Needs you</h2>
          <div className="grid gap-1.5 lg:grid-cols-2">
            {inbox.map((row) => (
              <Link
                key={row.href}
                href={row.href}
                // min-w-0: a grid item defaults to min-width:auto, so the
                // non-wrapping label inside sized the *track* instead of being
                // truncated by it — which pushed the whole page 200px wider
                // than a phone screen.
                className="group flex min-w-0 items-center gap-3 rounded-xl bg-card px-3.5 py-3 ring-1 ring-border transition-colors hover:bg-muted/50"
              >
                <row.icon className="size-4 shrink-0 text-[#b45309]" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-foreground">{row.label}</span>
                  {row.detail && <span className="block truncate text-xs text-muted-foreground">{row.detail}</span>}
                </span>
                <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-foreground">
                  {row.cta}
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Standing numbers. Every tile that names a set of students is a link
          to that exact set — a count you can't drill into is trivia. */}
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <StatTile
          label="With hours"
          value={withHours.length}
          sub={`of ${roster.length} students`}
          href="/admin/students?filter=has"
          tone="good"
        />
        <StatTile
          label="Zero hours"
          value={zeroHours.length}
          sub="haven't earned any"
          href="/admin/students?filter=zero"
          tone={zeroHours.length > roster.length / 2 ? "warn" : "default"}
        />
        <StatTile label="Hours awarded" value={totalHours} sub={`${semester.label} to date`} href="/admin/hours" />
        <StatTile
          label="To verify"
          value={needsVerifying.length}
          sub="unsigned shifts"
          href="/admin/today"
          tone={needsVerifying.length ? "warn" : "good"}
        />
        <StatTile label="Open shifts" value={opportunities.filter((o) => o.status === "open").length} sub={`${drafts.length} in drafts`} href="/admin/opportunities" />
        <StatTile label="On waitlists" value={waitlisted.length} sub="students queued" href="/admin/signups" />
        <StatTile label="Tabled" value={tabled.length} sub="blocking a club" href="/admin/paperwork?status=tabled" tone={tabled.length ? "warn" : "default"} />
        <StatTile label="Open tasks" value={openTasks.length} sub={`${awaitingAnswer.length} unanswered`} href="/admin/tasks" />
      </section>

      <section className="grid gap-3 lg:grid-cols-[1.6fr_1fr]">
        <ActivityHeatmap days={heat} title="Signup activity — last 12 weeks" />
        <HoursDistribution buckets={buckets} title="Where the roster sits" />
      </section>

      <section className="grid gap-3 lg:grid-cols-3">
        <div className="min-w-0 rounded-xl bg-card p-4 ring-1 ring-border lg:col-span-2">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-medium tracking-tight text-foreground">Coming up</h3>
            <Link href="/admin/calendar" className="text-xs text-muted-foreground hover:text-foreground">
              Calendar →
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">Nothing on the board. Create something.</p>
          ) : (
            <div className="mt-2.5 flex flex-col">
              {upcoming.map((o) => (
                <Link
                  key={o.id}
                  href={`/admin/signups?opportunityId=${o.id}`}
                  className="flex items-center gap-3 border-b border-border py-2 last:border-b-0 hover:bg-muted/40"
                >
                  <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-foreground">{o.title}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {formatOpportunityWhen(o.startsAt, o.endsAt)} · {o.location}
                    </span>
                  </span>
                  <SpotsBadge opportunity={o} compact />
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 rounded-xl bg-card p-4 ring-1 ring-border">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-medium tracking-tight text-foreground">Top contributors</h3>
            <Link href="/leaderboard" className="text-xs text-muted-foreground hover:text-foreground">
              All →
            </Link>
          </div>
          {topFive.length === 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">No hours awarded yet.</p>
          ) : (
            <ol className="mt-2.5 flex flex-col gap-1.5">
              {topFive.map((s, i) => (
                <li key={s.email} className="flex items-center gap-2 text-sm">
                  <span className="w-3 shrink-0 font-mono text-xs text-muted-foreground">{i + 1}</span>
                  <Link
                    href={`/admin/students/${encodeURIComponent(s.email)}`}
                    className="min-w-0 flex-1 truncate text-foreground hover:underline"
                  >
                    {displayName(s.name)}
                  </Link>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
                    {formatHours(s.totalHours)}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-border">
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-medium tracking-tight text-foreground">Recent changes</h3>
          <Link href="/admin/audit" className="text-xs text-muted-foreground hover:text-foreground">
            Full audit →
          </Link>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {auditCounts.map((c) => (
            <Link
              key={c.id}
              href={`/admin/audit?kind=${c.id}`}
              className="rounded-full px-2 py-0.5 text-[11px] text-muted-foreground ring-1 ring-border transition-colors hover:bg-muted hover:text-foreground"
            >
              {c.label} · {c.count}
            </Link>
          ))}
        </div>
        <div className="mt-2.5 flex flex-col">
          {auditEvents.slice(0, 6).map((e) => (
            <div key={e.id} className="flex items-center gap-3 border-b border-border py-1.5 text-sm last:border-b-0">
              <span className="min-w-0 flex-1 truncate text-foreground">{e.detail}</span>
              <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                {formatDistanceToNowStrict(new Date(e.at))} ago
              </span>
            </div>
          ))}
          {auditEvents.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nothing has changed yet.</p>}
        </div>
      </section>
    </Wide>
  );
}

function bucketCount(
  roster: { email: string }[],
  hours: Map<string, number>,
  min: number,
  max: number,
): number {
  return roster.filter((s) => {
    // Rounded first: a raw 9.5 fell between the "5-9" and "10-24" bands and
    // vanished from the chart, so the bars summed to one less than the roster.
    const h = roundUpHours(hours.get(s.email) ?? 0);
    return h >= min && h <= max;
  }).length;
}

/** `days` cells ending today, Sunday-aligned at the start so columns are weeks. */
function buildHeatDays(timestamps: string[], days: number): HeatDay[] {
  const counts = new Map<string, number>();
  for (const t of timestamps) {
    const key = t.slice(0, 10);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const out: HeatDay[] = [];
  const end = new Date();
  end.setHours(12, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  start.setDate(start.getDate() - start.getDay()); // back up to Sunday
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const key = d.toISOString().slice(0, 10);
    out.push({ date: key, count: counts.get(key) ?? 0, label: format(d, "EEE, MMM d") });
  }
  return out;
}
