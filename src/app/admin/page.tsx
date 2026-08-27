import Link from "next/link";
import { format } from "date-fns";
import { db } from "@/lib/data";
import { isStudentEmail } from "@/lib/students";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { SlidesButton } from "@/components/admin/slides-button";
import { AnnouncementsPanel } from "@/components/admin/announcements-panel";
import { cn } from "@/lib/utils";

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

  // Every metric is a count of work waiting. A zero here means nothing to do,
  // so the card is not rendered at all rather than shown as a proud "0".
  const metrics = [
    { label: "Attendance to confirm", value: cards.filter((c) => c.kind === "attendance").length, href: "/admin/triage" },
    { label: "Unstaffed events", value: cards.filter((c) => c.kind === "staffing").length, href: "/admin/triage" },
    { label: "Club files to review", value: cards.filter((c) => c.kind === "club_review").length, href: "/admin/triage" },
    { label: "Students with no hours", value: students.filter((s) => s.totalHours === 0).length, href: "/admin/hours" },
  ].filter((m) => m.value > 0);

  const comingUp = [...buckets.active, ...buckets.full, ...buckets.later].slice(0, 5);

  return (
    <div className="flex flex-col gap-6">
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

      <div className="grid gap-6 lg:grid-cols-3">
        <Panel title="Top contributors">
          {leaderboard.top.length === 0 ? (
            <Empty>No hours yet</Empty>
          ) : (
            <ol className="flex flex-col">
              {leaderboard.top.map((entry, i) => (
                <li key={`${entry.displayName}-${i}`} className="flex justify-between py-1 text-sm">
                  <span className="text-foreground">{entry.displayName}</span>
                  <span className="text-muted-foreground">{entry.hours}h</span>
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
                  <Link href={`/admin/signups?opportunityId=${o.id}`} className="truncate text-foreground hover:underline">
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
                <li key={e.id} className="flex justify-between gap-3 py-1 text-sm">
                  <span className="truncate text-foreground">{e.detail}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {format(new Date(e.at), "MMM d h:mm a")}
                  </span>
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
