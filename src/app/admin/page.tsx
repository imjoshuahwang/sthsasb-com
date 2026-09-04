import { cache, Suspense } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { db } from "@/lib/data";
import { getCachedAudit, getCachedRoster, getCachedTriageCards } from "@/lib/data/admin-cache";
import { isStudentEmail, properName } from "@/lib/students";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import { AuditBadge } from "@/components/admin/audit-badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shell/empty-state";
import { AnnouncementsPanel } from "@/components/admin/announcements-panel";
import { cn } from "@/lib/utils";
import { auditTimestamp, rankContributors, upcomingState } from "./dashboard-model";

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

      <Suspense fallback={<Skeleton className="h-20 w-full rounded-xl" />}>
        <MetricTiles />
      </Suspense>

      <Panel title="Announcements" className="t-dashboard-announcement">
        <Suspense fallback={<PanelFallback rows={3} />}>
          <Announcements />
        </Suspense>
      </Panel>

      {/* Two compact lists side by side; "Recent changes" gets the full width
          below them because its detail strings are the only content here that
          runs long — squeezed into a ~335px third column they had to wrap
          under their own timestamp to fit. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Panel title="Top contributors">
          <Suspense fallback={<PanelFallback />}>
            <TopContributors />
          </Suspense>
        </Panel>

        <Panel title="Coming up">
          <Suspense fallback={<PanelFallback />}>
            <ComingUp />
          </Suspense>
        </Panel>
      </div>

      <Panel title="Recent changes">
        <Suspense fallback={<PanelFallback rows={5} />}>
          <RecentChanges />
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

async function MetricTiles() {
  const [cards, people] = await Promise.all([triageCards(), students()]);

  // Every metric is a count of work waiting. A zero here means nothing to do,
  // so the card is not rendered at all rather than shown as a proud "0".
  const metrics = [
    { label: "Attendance to confirm", value: cards.filter((c) => c.kind === "attendance").length, href: "/admin/triage", destination: "Review attendance" },
    { label: "Unstaffed events", value: cards.filter((c) => c.kind === "staffing").length, href: "/admin/triage", destination: "Staff these events" },
    { label: "Club files to review", value: cards.filter((c) => c.kind === "club_review").length, href: "/admin/triage", destination: "Review club files" },
    { label: "Students with no hours", value: people.filter((s) => s.totalHours === 0).length, href: "/admin/hours", destination: "Review student hours" },
  ].filter((m) => m.value > 0);

  if (metrics.length === 0) {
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
    <div className={cn("t-content-reveal grid gap-3", METRIC_COLS[metrics.length] ?? "grid-cols-2 lg:grid-cols-4")}>
      {metrics.map((m) => (
        <DashboardMetricTile key={m.label} {...m} />
      ))}
    </div>
  );
}

/** Destination wording is deliberately in the link, not inferred from a
 * number. A person hovering or tabbing a tile should know what opens next. */
function DashboardMetricTile({
  label,
  value,
  href,
  destination,
}: {
  label: string;
  value: number;
  href: string;
  destination: string;
}) {
  return (
    <Link
      href={href}
      title={`${destination}: ${value} ${label.toLowerCase()}`}
      aria-label={`${destination}: ${value} ${label.toLowerCase()}`}
      className="t-dashboard-metric-card t-metric-press block rounded-xl border border-amber-500/30 bg-card p-3.5 shadow-xs transition-[border-color,box-shadow,transform] duration-150 ease-out hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm focus-visible:-translate-y-0.5 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <p className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{label}</p>
      <p className="t-number-in t-dashboard-metric-number mt-1.5 text-2xl font-semibold tracking-tight text-amber-600 tabular-nums dark:text-amber-400">{value}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{destination}</p>
    </Link>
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
            <span className="truncate text-foreground" title={entry.fullName}>{entry.fullName}</span>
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
      ? "text-amber-700 dark:text-amber-400"
      : "text-emerald-700 dark:text-emerald-400";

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
            <span className={cn("block h-full rounded-full", state.label === "Unstaffed" ? "bg-destructive" : state.label === "Open" ? "bg-emerald-500" : "bg-amber-500")} style={{ width: `${state.filledPercent}%` }} />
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

function RecentChangeRow({ event }: { event: Awaited<ReturnType<typeof getCachedAudit>>[number] }) {
  const timestamp = auditTimestamp(event.at);
  return (
    <li className="t-dashboard-audit-row grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 sm:grid-cols-[7rem_minmax(0,1fr)_auto]">
      <AuditBadge action={event.action} />
      <span className="line-clamp-2 text-foreground" title={event.detail}>{event.detail}</span>
      <time
        dateTime={event.at}
        title={timestamp.exact}
        aria-label={`${timestamp.relative}; exact local time ${timestamp.exact}`}
        className="t-dashboard-local-time col-start-2 cursor-help text-xs text-muted-foreground sm:col-start-3 sm:whitespace-nowrap"
      >
        {timestamp.relative}
      </time>
    </li>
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
    <section className={cn("flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs", className)}>
      <h2 className="border-b border-border px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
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

/** Panel chrome is already painted by the time these show, so the fallbacks
 *  are just the rows — same padding and divider rhythm as the real lists, so
 *  nothing shifts when the data lands. */
function PanelFallback({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-1 flex-col divide-y divide-border">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="px-4 py-2.5">
          <Skeleton className="h-4 w-full" />
        </div>
      ))}
    </div>
  );
}

function HeaderFallback() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-7 w-40" />
      <Skeleton className="h-4 w-64" />
    </div>
  );
}
