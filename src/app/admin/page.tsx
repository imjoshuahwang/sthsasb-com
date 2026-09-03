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
import { StatTile } from "@/components/shell/stat-tile";
import { EmptyState } from "@/components/shell/empty-state";
import { AnnouncementsPanel } from "@/components/admin/announcements-panel";
import { cn } from "@/lib/utils";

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
        <Suspense fallback={<PanelFallback />}>
          <RecentChanges />
        </Suspense>
      </Panel>

      <Panel title="Announcements">
        <Suspense fallback={<PanelFallback />}>
          <Announcements />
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
    { label: "Attendance to confirm", value: cards.filter((c) => c.kind === "attendance").length, href: "/admin/triage" },
    { label: "Unstaffed events", value: cards.filter((c) => c.kind === "staffing").length, href: "/admin/triage" },
    { label: "Club files to review", value: cards.filter((c) => c.kind === "club_review").length, href: "/admin/triage" },
    { label: "Students with no hours", value: people.filter((s) => s.totalHours === 0).length, href: "/admin/hours" },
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
        <StatTile key={m.label} label={m.label} value={m.value} href={m.href} tone="warn" />
      ))}
    </div>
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
  const top = roster
    .filter((s) => s.totalHours > 0)
    .sort((a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name))
    .slice(0, 5)
    .map((s) => ({ email: s.email, fullName: properName(s.name), hours: Math.round(s.totalHours * 100) / 100 }));

  if (top.length === 0) {
    return <PanelEmpty title="No hours yet" hint="Approved hours land here as students log them." />;
  }
  return (
    <ol className="t-content-reveal flex flex-1 flex-col divide-y divide-border">
      {top.map((entry, i) => (
        <li key={entry.email} className="flex justify-between gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40">
          <span className="flex min-w-0 flex-1 items-baseline gap-2">
            <span className="w-4 shrink-0 text-xs text-muted-foreground">{i + 1}</span>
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
        <li key={o.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 focus-within:bg-muted/40">
          <Link
            href={`/admin/signups?opportunityId=${o.id}`}
            className="min-w-0 flex-1 truncate text-foreground hover:underline"
          >
            {o.title}
          </Link>
          <span className={cn("shrink-0 text-muted-foreground", o.confirmedCount === 0 && "text-destructive")}>
            {format(new Date(`${schoolDateOf(o.startsAt)}T12:00:00`), "MMM d")} · {o.confirmedCount}/{o.capacity}
          </span>
        </li>
      ))}
    </ul>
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
        <li
          key={e.id}
          className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1 px-4 py-2.5 text-sm transition-colors hover:bg-muted/40 sm:grid-cols-[7rem_minmax(0,1fr)_auto]"
        >
          <AuditBadge action={e.action} />
          <span className="line-clamp-2 text-foreground" title={e.detail}>
            {e.detail}
          </span>
          <span className="col-start-2 text-xs text-muted-foreground sm:col-start-3 sm:whitespace-nowrap">
            {format(new Date(e.at), "MMM d h:mm a")}
          </span>
        </li>
      ))}
    </ul>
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
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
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
  return <EmptyState title={title} hint={hint} className="flex-1 justify-center border-0 px-4 py-8" />;
}

/** Panel chrome is already painted by the time these show, so the fallbacks
 *  are just the rows — same padding and divider rhythm as the real lists, so
 *  nothing shifts when the data lands. */
function PanelFallback() {
  return (
    <div className="flex flex-1 flex-col divide-y divide-border">
      {Array.from({ length: 4 }).map((_, i) => (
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
