import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, Sparkles } from "lucide-react";
import { db } from "@/lib/data";
import { isStudentEmail } from "@/lib/students";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { SlidesButton } from "@/components/admin/slides-button";
import { AnnouncementsPanel } from "@/components/admin/announcements-panel";
import { AuditBadge } from "@/components/admin/audit-badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shell/page-header";
import { StatTile } from "@/components/shell/stat-tile";
import { EmptyState } from "@/components/shell/empty-state";
import { cn } from "@/lib/utils";

// The mock backend is in-process state that changes at request time, and the
// triage counts have to be true the moment the page renders.
export const dynamic = "force-dynamic";

// Zero-value metrics are dropped, so the surviving tiles have to expand to
// fill the row — a fixed 4-up grid leaves a dead cell whenever a queue clears.
const METRIC_COLS: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-1 sm:grid-cols-3",
  4: "grid-cols-2 lg:grid-cols-4",
};

export default async function AdminDashboardPage() {
  const [cards, leaderboard, people, opportunities, audit, announcements] = await Promise.all([
    db.listTriageCards(),
    db.leaderboard(),
    db.listStudents(),
    db.listOpportunities({ includeHidden: true }),
    db.listAudit(8),
    db.listAnnouncements({ activeOnly: true }),
  ]);

  const students = people.filter((p) => isStudentEmail(p.email));
  // eslint-disable-next-line react-hooks/purity -- per-request render, see `dynamic` above
  const buckets = bucketOpportunities(opportunities, Date.now());

  // Every metric is a count of work waiting. A zero here means nothing to do,
  // so the card is not rendered at all rather than shown as a proud "0".
  const metrics = [
    { label: "Attendance to confirm", value: cards.filter((c) => c.kind === "attendance").length, href: "/admin/triage" },
    { label: "Unstaffed events", value: cards.filter((c) => c.kind === "staffing").length, href: "/admin/triage" },
    { label: "Club files to review", value: cards.filter((c) => c.kind === "club_review").length, href: "/admin/triage" },
    { label: "Students with no hours", value: students.filter((s) => s.totalHours === 0).length, href: "/admin/hours" },
  ].filter((m) => m.value > 0);

  // Date-sorted across active+full+later, not bucket-major — otherwise every
  // open event outranks every full (waitlist-only) one regardless of which
  // is actually happening sooner. `past` stays excluded.
  const comingUp = [...buckets.active, ...buckets.full, ...buckets.later]
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
    .slice(0, 5);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Dashboard"
        subtitle={
          cards.length > 0
            ? `${cards.length} ${cards.length === 1 ? "decision" : "decisions"} waiting · ${students.length} students`
            : `Queue clear · ${students.length} students`
        }
        actions={
          <>
            <SlidesButton />
            {cards.length > 0 ? (
              <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/admin/triage" />}>
                Open triage ({cards.length})
              </Button>
            ) : null}
          </>
        }
      />

      <Link
        href="/admin/gatsby"
        className="group flex items-center gap-4 rounded-xl border border-primary/20 bg-primary/5 p-4 shadow-xs transition-colors hover:border-primary/40 hover:bg-primary/10"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Sparkles className="size-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold tracking-tight text-foreground">Gatsby</span>
          <span className="block text-sm text-muted-foreground">
            Plan events, message the team, and track paperwork in one place.
          </span>
        </span>
        <ArrowRight className="size-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>

      {metrics.length > 0 ? (
        <div className={cn("grid gap-3", METRIC_COLS[metrics.length] ?? "grid-cols-2 lg:grid-cols-4")}>
          {metrics.map((m) => (
            <StatTile key={m.label} label={m.label} value={m.value} href={m.href} tone="warn" />
          ))}
        </div>
      ) : (
        <EmptyState
          title="Nothing waiting"
          hint="Attendance is confirmed, every event is staffed, and no club filing is pending."
          action={
            <Link href="/admin/opportunities" className="text-sm text-primary hover:underline">
              Post the next event
            </Link>
          }
        />
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Panel title="Top contributors">
          {leaderboard.top.length === 0 ? (
            <PanelEmpty title="No hours yet" hint="Approved hours land here as students log them." />
          ) : (
            <ol className="flex flex-1 flex-col divide-y divide-border">
              {leaderboard.top.map((entry, i) => (
                <li key={`${entry.displayName}-${i}`} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
                  <span className="flex min-w-0 flex-1 items-baseline gap-2">
                    <span className="w-4 shrink-0 text-xs text-muted-foreground">{i + 1}</span>
                    <span className="truncate text-foreground">{entry.displayName}</span>
                  </span>
                  <span className="shrink-0 text-muted-foreground">{entry.hours}h</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel title="Coming up">
          {comingUp.length === 0 ? (
            <PanelEmpty title="Nothing scheduled" hint="Events you post show up here until they've happened." />
          ) : (
            <ul className="flex flex-1 flex-col divide-y divide-border">
              {comingUp.map((o) => (
                <li key={o.id} className="flex justify-between gap-3 px-4 py-2.5 text-sm">
                  <Link
                    href={`/admin/signups?opportunityId=${o.id}`}
                    className="min-w-0 flex-1 truncate text-foreground hover:underline"
                  >
                    {o.title}
                  </Link>
                  <span className={cn("shrink-0 text-muted-foreground", o.confirmedCount === 0 && "text-destructive")}>
                    {format(new Date(o.startsAt), "MMM d")} · {o.confirmedCount}/{o.capacity}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Recent changes">
          {audit.length === 0 ? (
            <PanelEmpty title="No activity" hint="Every edit anyone makes gets logged here." />
          ) : (
            <ul className="flex flex-1 flex-col divide-y divide-border">
              {audit.map((e) => (
                <li key={e.id} className="flex flex-col gap-1 px-4 py-2.5 text-sm">
                  {/* Detail strings run long (the roster import writes a full sentence) and
                      the column is ~335px, so the timestamp sits under the text rather than
                      stealing width from it. */}
                  <span className="flex min-w-0 items-start gap-2">
                    <AuditBadge action={e.action} />
                    <span className="line-clamp-2 text-foreground" title={e.detail}>
                      {e.detail}
                    </span>
                  </span>
                  <span className="text-xs text-muted-foreground">{format(new Date(e.at), "MMM d h:mm a")}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <Panel title="Announcements">
        <AnnouncementsPanel announcements={announcements} />
      </Panel>
    </div>
  );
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
function PanelEmpty({ title, hint }: { title: string; hint: string }) {
  return <EmptyState title={title} hint={hint} className="flex-1 justify-center border-0 px-4 py-8" />;
}
