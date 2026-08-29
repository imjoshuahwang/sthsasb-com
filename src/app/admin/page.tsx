import Link from "next/link";
import { format } from "date-fns";
import { ArrowRight, Sparkles } from "lucide-react";
import { db } from "@/lib/data";
import { isStudentEmail } from "@/lib/students";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { SlidesButton } from "@/components/admin/slides-button";
import { AnnouncementsPanel } from "@/components/admin/announcements-panel";
import { AuditBadge } from "@/components/admin/audit-badge";
import { ActivityHeatmap, type HeatDay } from "@/components/admin/dashboard/activity-heatmap";
import { cn } from "@/lib/utils";

const HEATMAP_DAYS = 84; // 12 full weeks

// The mock backend is in-process state that changes at request time, and the
// triage counts have to be true the moment the page renders.
export const dynamic = "force-dynamic";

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

  // Signup activity heatmap: no aggregate-all-signups method on DataAPI, so
  // this is a per-opportunity loop — dashboard décor, not a hot path.
  const signupsByOpportunity = await Promise.all(opportunities.map((o) => db.listSignups(o.id)));
  const countsByDay = new Map<string, number>();
  for (const roster of signupsByOpportunity) {
    for (const s of roster) {
      if (s.state !== "active") continue;
      const day = s.createdAt.slice(0, 10);
      countsByDay.set(day, (countsByDay.get(day) ?? 0) + 1);
    }
  }
  // Weeks render as columns of 7 starting from index 0 = Sunday, so the range
  // has to start on a Sunday for the fixed Mon/Wed/Fri row labels to line up.
  // eslint-disable-next-line react-hooks/purity -- per-request render, see `dynamic` above
  const heatmapEnd = new Date(Date.now());
  const heatmapStart = new Date(heatmapEnd.getTime() - (HEATMAP_DAYS - 1) * 86_400_000);
  heatmapStart.setUTCDate(heatmapStart.getUTCDate() - heatmapStart.getUTCDay());
  const heatmapSpan = Math.round((heatmapEnd.getTime() - heatmapStart.getTime()) / 86_400_000) + 1;
  const heatDays: HeatDay[] = Array.from({ length: heatmapSpan }, (_, i) => {
    const date = new Date(heatmapStart.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    return { date, count: countsByDay.get(date) ?? 0, label: date };
  });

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
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metrics.map((m) => (
            <Link
              key={m.label}
              href={m.href}
              className="rounded-[11px] border border-border bg-card p-3 shadow-xs transition-colors hover:border-primary/40"
            >
              <p className="text-2xl font-semibold tracking-tight text-foreground">{m.value}</p>
              <p className="text-xs text-muted-foreground">{m.label}</p>
            </Link>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Nothing waiting.</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SlidesButton />
        {cards.length > 0 ? (
          <Link href="/admin/triage" className="text-sm text-primary hover:underline">
            Open triage ({cards.length})
          </Link>
        ) : null}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <Panel title="Top contributors">
          {leaderboard.top.length === 0 ? (
            <Empty>No hours yet</Empty>
          ) : (
            <ol className="flex flex-col">
              {leaderboard.top.map((entry, i) => (
                <li key={`${entry.displayName}-${i}`} className="flex justify-between gap-3 py-1 text-sm">
                  <span className="min-w-0 flex-1 truncate text-foreground">{entry.displayName}</span>
                  <span className="shrink-0 text-muted-foreground">{entry.hours}h</span>
                </li>
              ))}
            </ol>
          )}
        </Panel>

        <Panel title="Coming up">
          {comingUp.length === 0 ? (
            <Empty>Nothing scheduled</Empty>
          ) : (
            <ul className="flex flex-col">
              {comingUp.map((o) => (
                <li key={o.id} className="flex justify-between gap-3 py-1 text-sm">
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
            <Empty>No activity</Empty>
          ) : (
            <ul className="flex flex-col">
              {audit.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-1 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <AuditBadge action={e.action} />
                    <span className="truncate text-foreground">{e.detail}</span>
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {format(new Date(e.at), "MMM d h:mm a")}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <ActivityHeatmap days={heatDays} title="Signup activity" />

      <Panel title="Announcements">
        <AnnouncementsPanel announcements={announcements} />
      </Panel>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
