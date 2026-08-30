import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { Container } from "@/components/shell/container";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { HistoricalBadge } from "@/components/historical-badge";
import { SignupRow } from "./signup-row";
import { RequestHoursForm } from "./request-hours-form";

// Hardcoded for now — the semester hour target will come from an admin
// config value once that surface exists, rather than being fixed here.
const SEMESTER_HOURS_GOAL = 25;

export default async function MyHoursPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/me");

  const [{ entries, total }, mySignups] = await Promise.all([
    db.getHours(session.email),
    db.listSignupsForStudent(session.email),
  ]);

  // This Server Component runs fresh per request (no "use cache" on this
  // route), so reading the current time here is safe — it can't go stale
  // the way it would inside a cached/memoized render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  const upcoming = mySignups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() >= now)
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt));

  const progressPct = Math.min(100, Math.round((total / SEMESTER_HOURS_GOAL) * 100));

  return (
    <Container className="flex flex-col gap-8 py-10">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">My Hours</h1>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-2">
          <div className="flex items-baseline gap-2">
            <span className="text-4xl font-semibold tracking-tight text-foreground">{total}</span>
            <span className="text-sm text-muted-foreground">hours earned</span>
          </div>
          <div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-muted-foreground">
              {total} / {SEMESTER_HOURS_GOAL}
            </p>
          </div>
        </CardContent>
      </Card>

      <RequestHoursForm />

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Hours history</h2>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hours logged yet.</p>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>What</TableHead>
                  <TableHead>When</TableHead>
                  <TableHead>Hours</TableHead>
                  <TableHead>Source</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((h) => (
                  <TableRow key={h.id}>
                    <TableCell>
                      <span className="flex flex-wrap items-center gap-2">
                        {h.opportunityTitle ?? h.note ?? "—"}
                        {h.historical ? <HistoricalBadge /> : null}
                      </span>
                    </TableCell>
                    <TableCell>{format(new Date(h.createdAt), "MMM d, yyyy")}</TableCell>
                    <TableCell>{h.hours}</TableCell>
                    <TableCell className="capitalize text-muted-foreground">
                      {h.source.replace("_", " ")}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">My signups</h2>
        {upcoming.length === 0 ? (
          <Link href="/" className="text-sm text-foreground underline underline-offset-2 hover:no-underline">
            Browse opportunities
          </Link>
        ) : (
          <div className="flex flex-col gap-2">
            {upcoming.map((s) => (
              <SignupRow key={s.id} signup={s} />
            ))}
          </div>
        )}
      </div>
    </Container>
  );
}
