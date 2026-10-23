import { cache, Suspense } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { db } from "@/lib/data";
import { getCachedAudit, getCachedRoster, getCachedTriageCards } from "@/lib/data/admin-cache";
import { isStudentEmail, properName } from "@/lib/students";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import { AuditBadge } from "@/components/admin/audit-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/page-header";
import { RuleSkeleton } from "@/components/shell/rule-skeleton";
import { StatTile } from "@/components/shell/stat-tile";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shell/empty-state";
import { AtRiskPanel } from "@/components/admin/at-risk-panel";
import { AnnouncementsPanel } from "@/components/admin/announcements-panel";
import { cn } from "@/lib/utils";
import { DashboardAuditTime } from "./dashboard-audit-time";
import { getSession } from "@/lib/auth";
import { CancellationSeen } from "./cancellation-seen";
import { FIRST_RUN_STEPS, isFirstRun, rankContributors, upcomingState } from "./dashboard-model";

// Zero-value metrics are dropped, so the surviving tiles have to expand to
// fill the row — a fixed 4-up grid leaves a dead cell whenever a queue clears.
const METRIC_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
};

/**
 * The page itself is synchronous on purpose: it renders the frame (panel
 * chrome, grid, titles) immediately and hands every data-backed section its
 * own Suspense boundary, so a slow query holds up one card instead of the
 * whole screen. Reads go through src/lib/data/admin-cache.ts, and the sections
 * that ask for the same cached entry (header and metrics both want the triage
 * deck and the roster) share it rather than issuing a second query.
 *
 * No `force-dynamic` here — the /admin layout reads the session cookie, which
 * already makes this whole subtree dynamic. Declaring it again only defeated
 * the caching this page now depends on.
 */
export default function AdminDashboardPage() {
  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<HeaderFallback />}>
        <DashboardHeader />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-20 w-full" />}>
        <MetricTiles />
      </Suspense>

      <Suspense fallback={null}>
        <AtRisk />
      </Suspense>

      <Panel title="Announcements" className="t-dashboard-announcement">
        <Suspense fallback={<RuleSkeleton rows={3} />}>
          <Announcements />
        </Suspense>
      </Panel>

      {/* Two compact lists side by side; "Recent changes" gets the full width
          below them because its detail strings are the only content here that
          runs long — squeezed into a ~335px third column they had to wrap
          under their own timestamp to fit. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Top contributors">
          <Suspense fallback={<RuleSkeleton rows={4} />}>
            <TopContributors />
          </Suspense>
        </Panel>

        <Panel title="Coming up">
          <Suspense fallback={<RuleSkeleton rows={4} />}>
            <ComingUp />
          </Suspense>
        </Panel>
      </div>

      <Panel title="Recent changes">
        <Suspense fallback={<RuleSkeleton rows={5} />}>
          <RecentChanges />
        </Suspense>
      </Panel>

      <Panel title="Recent cancellations">
        <Suspense fallback={<RuleSkeleton rows={3} />}>
          <RecentCancellations />
        </Suspense>
      </Panel>
    </div>
  );
}

/** The roster includes staff, so every student-facing count filters it. */
const students = cache(async function students() {
  return (await getCachedRoster()).filter((p) => isStudentEmail(p.email));
});
const triageCards = cache(getCachedTriageCards);

async function DashboardHeader() {
  const [cards, people] = await Promise.all([triageCards(), students()]);
  return (
    <PageHeader
      className="t-content-reveal"
      title="Dashboard"
      subtitle={
        cards.length > 0
          ? `${cards.length} ${cards.length === 1 ? "decision" : "decisions"} waiting · ${people.length} students`
          : `Queue clear · ${people.length} students`
      }
      actions={
        cards.length > 0 ? (
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/admin/triage" />}>
            Open triage ({cards.length})
          </Button>
        ) : null
      }
    />
  );
}

export async function MetricTiles() {
  const [cards, people] = await Promise.all([triageCards(), students()]);

  // Every metric is a count of work waiting. A zero here means nothing to do,
  // so the tile is not rendered at all rather than shown as a proud "0".
  // Orange (tone "warn") belongs to attendance alone: it is the one deadline.
  const metrics = [
    { label: "Attendance to confirm", value: cards.filter((c) => c.kind === "attendance").length, href: "/admin/triage", sub: "Review attendance", tone: "warn" as const },
    { label: "Unstaffed events", value: cards.filter((c) => c.kind === "staffing").length, href: "/admin/triage", sub: "Staff these events", tone: "default" as const },
    { label: "Club files to review", value: cards.filter((c) => c.kind === "club_review").length, href: "/admin/triage", sub: "Review club files", tone: "default" as const },
    { label: "Students with no hours", value: people.filter((s) => s.totalHours === 0).length, href: "/admin/hours", sub: "Review student hours", tone: "default" as const },
  ].filter((m) => m.value > 0);

  if (metrics.length === 0) {
    const opportunities = await db.listOpportunities({ includeHidden: true });
    if (isFirstRun({ opportunityCount: opportunities.length, studentCount: people.length })) {
      return <FirstRunGuide />;
    }
    return (
      <EmptyState
        title="Nothing waiting"
        hint="Attendance is confirmed, every event is staffed, and no club filing is pending."
        action={
          <Link href="/admin/opportunities" className="text-sm text-primary hover:underline">
            Post the next event
          </Link>
        }
      />
    );
  }

  return (
    <div className={cn("t-content-reveal grid gap-x-6 gap-y-2", METRIC_COLS[metrics.length] ?? "grid-cols-2 lg:grid-cols-4")}>
      {metrics.map((m) => (
        <StatTile key={m.label} {...m} />
      ))}
    </div>
  );
}

/** Three hairline-ruled steps for an empty install; each links to where it happens. */
function FirstRunGuide() {
  return (
    <ol className="t-content-reveal grid grid-cols-1 gap-x-6 sm:grid-cols-3">
      {FIRST_RUN_STEPS.map((step, i) => (
        <li key={step.title} data-step={i + 1} className="border-t border-border py-3.5">
          <p className="label text-muted-foreground">Step {i + 1}</p>
          <p className="mt-1.5 font-display text-xl text-foreground">{step.title}</p>
          <p className="mt-1 text-sm text-muted-foreground">{step.hint}</p>
          <Link href={step.href} className="mt-2 inline-block text-sm text-primary hover:underline">
            {step.cta}
          </Link>
        </li>
      ))}
    </ol>
  );
}

/**
 * Admin surfaces show canonical full names; the public board at /leaderboard
 * shows initials on purpose and is untouched.
 *
 * Built from the roster rather than from db.leaderboard() because
 * `Leaderboard.top` is `{ displayName, hours }` and carries no email, so an
 * initialled name cannot be mapped back to a full one. This mirrors
 * buildLeaderboard()/rank() in src/lib/data/derive.ts step for step:
 *   1. students only          — `students()` above; isStudentEmail() itself
 *      excludes admin addresses, which is derive.ts's first filter
 *   2. earners only           — totalHours > 0
 *   3. hours desc, name asc   — same tiebreak, so ties cannot reorder
 *   4. top 5, rounded to cents — same slice, same rounding
 * If this drifts from derive.ts, the admin and public boards disagree about
 * who is in the top five, which is a worse bug than the one it fixes.
 *
 * Reads the same cached roster the header and metric tiles already asked for,
 * so it costs a cache hit rather than another query.
 */
async function TopContributors() {
  const roster = await students();
  const top = rankContributors(roster, properName);

  if (top.length === 0) {
    return <PanelEmpty title="No approved student hours yet" hint="Approved hours will appear here as students log them." />;
  }
  return (
    <ol className="t-content-reveal t-dashboard-leaderboard flex flex-1 flex-col divide-y divide-border">
      {top.map((entry) => (
        <li key={entry.email} className="t-dashboard-contributor-row flex justify-between gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 focus-within:bg-muted/40">
          <span className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="t-dashboard-rank w-14 shrink-0 text-xs text-muted-foreground" aria-label={entry.tied ? `Tied for rank ${entry.rank}` : `Rank ${entry.rank}`}>
              {entry.tied ? `Tied #${entry.rank}` : `#${entry.rank}`}
            </span>
            <Link href={`/admin/students/${encodeURIComponent(entry.email)}`} className="truncate text-foreground hover:underline" title={entry.fullName}>{entry.fullName}</Link>
          </span>
          <span className="shrink-0 text-muted-foreground">{entry.hours}h</span>
        </li>
      ))}
    </ol>
  );
}

async function ComingUp() {
  const opportunities = await db.listOpportunities({ includeHidden: true });
  // eslint-disable-next-line react-hooks/purity -- rendered per request: the /admin layout reads the session cookie, so nothing under it is prerendered
  const buckets = bucketOpportunities(opportunities, Date.now());

  // Date-sorted across active+full+later, not bucket-major — otherwise every
  // open event outranks every full (waitlist-only) one regardless of which
  // is actually happening sooner. `past` stays excluded.
  const comingUp = [...buckets.active, ...buckets.full, ...buckets.later]
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 5);

  if (comingUp.length === 0) return <PanelEmpty title="Nothing scheduled" />;

  return (
    <ul className="t-content-reveal flex flex-1 flex-col divide-y divide-border">
      {comingUp.map((o) => (
        <ComingUpRow key={o.id} opportunity={o} />
      ))}
    </ul>
  );
}

function ComingUpRow({ opportunity }: { opportunity: Awaited<ReturnType<typeof db.listOpportunities>>[number] }) {
  const state = upcomingState(opportunity);
  const statusTone = state.label === "Unstaffed"
    ? "text-destructive"
    : state.label === "Full" || state.label === "Waitlisted" || state.label === "Closed"
      ? "text-muted-foreground"
      : "text-primary";

  return (
    <li className="t-dashboard-coming-up-row flex gap-3 px-4 py-3 text-sm transition-colors hover:bg-muted/40 focus-within:bg-muted/40">
      <div className="min-w-0 flex-1">
        <Link href={`/admin/signups?opportunityId=${opportunity.id}`} className="block truncate text-foreground hover:underline">
          {opportunity.title}
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="font-medium text-muted-foreground">{format(new Date(`${schoolDateOf(opportunity.startsAt)}T12:00:00`), "MMM d")} · {state.urgency}</span>
          <span className={cn("font-medium", statusTone)}>{state.label}</span>
          <span className="text-muted-foreground">{state.detail}</span>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <div
            className="t-dashboard-capacity h-1.5 min-w-16 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label={`${opportunity.title} capacity`}
            aria-valuemin={0}
            aria-valuemax={Math.max(opportunity.capacity, 1)}
            aria-valuenow={Math.min(Math.max(opportunity.confirmedCount, 0), Math.max(opportunity.capacity, 1))}
            aria-valuetext={state.capacityLabel}
          >
            <span className={cn("block h-full rounded-full", state.label === "Unstaffed" ? "bg-destructive" : state.label === "Open" ? "bg-primary" : "bg-muted-foreground")} style={{ width: `${state.filledPercent}%` }} />
          </div>
          <span className="shrink-0 tabular-nums text-xs text-muted-foreground">{state.capacityLabel}</span>
        </div>
      </div>
    </li>
  );
}

async function RecentChanges() {
  const audit = await getCachedAudit(8);
  if (audit.length === 0) {
    return <PanelEmpty title="No activity" hint="Every edit anyone makes gets logged here." />;
  }
  return (
    <ul className="t-content-reveal flex flex-1 flex-col divide-y divide-border">
      {/* Full width now, so the three parts get their own grid tracks and line
          up down the list instead of each row sizing itself. The timestamp is
          back on the same line: at this width it no longer has to steal room
          from a detail string to fit. */}
      {audit.map((e) => (
        <RecentChangeRow key={e.id} event={e} />
      ))}
    </ul>
  );
}

async function RecentCancellations() {
  const session = await getSession();
  if (!session?.isStaff) return null;
  const feed = await db.getCancellationFeed(session.email, new Date());
  if (feed.rows.length === 0) return <PanelEmpty title="No recent cancellations" />;
  const latest = feed.rows[0].at;
  return <>
    {feed.rows.some((row) => row.isNew) && <CancellationSeen at={latest} />}
    <ul className="divide-y divide-border">
      {feed.rows.map((row) => <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
        <span className="font-medium text-foreground">{row.studentName}</span>
        <Link href={`/admin/signups?opportunityId=${encodeURIComponent(row.shiftId)}`} className="text-primary hover:underline">{row.shiftTitle}</Link>
        {row.isNew && <Badge>New</Badge>}
        {row.isLate && <Badge variant="warn">Late cancel</Badge>}
        {row.hasOpenSeat && <Badge variant="outline">Open seat</Badge>}
        {row.hasShortCrew && <Badge variant="destructive">Short crew</Badge>}
        <time dateTime={row.at} className="ml-auto text-xs text-muted-foreground">{new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(row.at))}</time>
      </li>)}
    </ul>
    <Link href="/admin/audit" className="self-end px-4 py-3 text-sm text-primary hover:underline">Full audit →</Link>
  </>;
}

function RecentChangeRow({ event }: { event: Awaited<ReturnType<typeof getCachedAudit>>[number] }) {
  return (
    <li className="t-dashboard-audit-row grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
      <AuditBadge action={event.action} />
      <Link href="/admin/audit" className="line-clamp-2 text-foreground hover:underline" title={event.detail}>{event.detail}</Link>
      <DashboardAuditTime at={event.at} />
    </li>
  );
}

/** Appears only inside the lead window and only when someone is projected short. */
async function AtRisk() {
  const list = await db.listAtRiskStudents();
  if (list.length === 0) return null;
  return (
    <Panel title="At risk">
      <AtRiskPanel list={list} today={schoolDateOf(new Date())} />
    </Panel>
  );
}

async function Announcements() {
  const announcements = await db.listAnnouncements();
  return <AnnouncementsPanel announcements={announcements} />;
}

/**
 * Every section on this page is a bounded card — a titled bar over its own
 * surface. Columns stretch to the tallest one in the row, and the body takes
 * the slack, so a short list leaves filled card instead of white page.
 */
function Panel({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col border-t border-border", className)}>
      <h2 className="label py-2.5 text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** The panel already draws the boundary, so the empty state inside it drops
 *  its own border and just centres in whatever height the row gives it. */
function PanelEmpty({ title, hint }: { title: string; hint?: string }) {
  return <EmptyState title={title} hint={hint} className="t-dashboard-empty flex-1 justify-center border-0 px-4 py-8" />;
}

function HeaderFallback() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-4 w-64" />
    </div>
  );
}
