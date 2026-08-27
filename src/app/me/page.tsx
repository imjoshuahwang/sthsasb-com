import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { Container } from "@/components/shell/container";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from "@/components/ui/table";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { currentSemester, semestersFromDates } from "@/lib/semester";
import { cn } from "@/lib/utils";
import { SignupRow } from "./signup-row";

export default async function MyHoursPage(props: PageProps<"/me">) {
  const session = await getSession();
  if (!session) redirect("/login?next=/me");

  const searchParams = await props.searchParams;
  const semParam = typeof searchParams.sem === "string" ? searchParams.sem : null;

  const current = currentSemester();
  const [dates, mySignups] = await Promise.all([
    db.listHoursDates(),
    db.listSignupsForStudent(session.email),
  ]);
  // Newest-first, always includes the current semester even with zero entries.
  const semesters = semestersFromDates(dates);
  const selected = semesters.find((s) => s.id === semParam) ?? current;
  const isCurrent = selected.id === current.id;

  const { entries, total } = await db.getHours(session.email, {
    startsAt: selected.startsAt,
    endsAt: selected.endsAt,
  });

  // This Server Component runs fresh per request (no "use cache" on this
  // route), so reading the current time here is safe — it can't go stale
  // the way it would inside a cached/memoized render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  // A shift stays in "My signups" while it's happening — only drops off once
  // it's over, not the moment it starts. Only meaningful for the live
  // semester — past semesters are read-only history.
  const upcoming = isCurrent
    ? mySignups
        .filter((s) => new Date(s.opportunity.endsAt).getTime() >= now)
        .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt))
    : [];

  // Confirmed signups for shifts that already ended, with no hours entry
  // linked to them yet (matched via HoursEntry.signupId) — i.e. worked but
  // not yet confirmed by Mr. Pham. Waitlisted signups are excluded: if the
  // student never got a confirmed spot, there's nothing pending to show.
  const hoursSignupIds = new Set(entries.map((h) => h.signupId).filter((v): v is string => Boolean(v)));
  const pending = isCurrent
    ? mySignups
        .filter(
          (s) =>
            s.slot === "confirmed" &&
            new Date(s.opportunity.endsAt).getTime() < now &&
            !hoursSignupIds.has(s.id),
        )
        .sort((a, b) => b.opportunity.endsAt.localeCompare(a.opportunity.endsAt))
    : [];

  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-10">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">My ASB Hours</h1>
        <p className="mt-1 text-sm text-muted-foreground">Signed in as {session.name}</p>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 pt-2">
          <div className="flex items-baseline gap-2">
            <span className="text-5xl font-bold tabular-nums tracking-tight text-foreground sm:text-6xl">
              {total}
            </span>
            <span className="text-sm text-muted-foreground">
              {isCurrent ? "hours earned this semester" : `hours earned in ${selected.label}`}
            </span>
          </div>
          <p className="rounded-[9px] bg-muted/60 px-3 py-2 text-sm font-medium text-foreground">
            Hours reset each semester. This is {current.label}.
          </p>
        </CardContent>
      </Card>

      {semesters.length > 1 ? (
        <div className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-foreground">Semester</h2>
          <div className="flex flex-wrap gap-2">
            {semesters.map((s) => {
              const active = s.id === selected.id;
              return (
                <Link
                  key={s.id}
                  href={s.id === current.id ? "/me" : `/me?sem=${s.id}`}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {s.shortLabel}
                  {s.id === current.id ? " · now" : ""}
                </Link>
              );
            })}
          </div>
          {!isCurrent ? (
            <p className="text-xs text-muted-foreground">
              You&apos;re looking at a past semester — this is read-only history.
            </p>
          ) : null}
        </div>
      ) : null}

      {isCurrent && pending.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-foreground">Waiting on Mr. Pham</h2>
          <p className="-mt-1 text-xs text-muted-foreground">
            Signing up doesn&apos;t add hours — they land once Mr. Pham marks you attended.
          </p>
          <div className="flex flex-col gap-2">
            {pending.map((s) => (
              <div
                key={s.id}
                className="flex flex-col gap-3 rounded-[11px] border border-dashed border-border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-foreground">{s.opportunity.title}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatOpportunityWhen(s.opportunity.startsAt, s.opportunity.endsAt)} ·{" "}
                    {s.opportunity.location}
                  </p>
                </div>
                <Badge variant="outline">
                  Waiting on Mr. Pham to confirm — {s.opportunity.hoursValue}h pending
                </Badge>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-3">
        <h2 className="text-sm font-medium text-foreground">Hours history — {selected.label}</h2>
        {entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">No hours logged for {selected.label} yet.</p>
        ) : (
          <>
            {/* Phones: one card per entry — a 4-column table is too dense to read at that width. */}
            <div className="flex flex-col gap-2 sm:hidden">
              {entries.map((h) => (
                <div key={h.id} className="rounded-[11px] border border-border bg-card p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium text-foreground">
                      {h.opportunityTitle ?? h.note ?? "Hours entry"}
                    </p>
                    <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                      {h.hours}h
                    </span>
                  </div>
                  <p className="mt-1 text-xs capitalize text-muted-foreground">
                    {format(new Date(h.createdAt), "MMM d, yyyy")} · {h.source.replace("_", " ")}
                  </p>
                </div>
              ))}
            </div>

            <div className="hidden overflow-hidden rounded-[11px] border border-border bg-card shadow-xs sm:block">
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
                      <TableCell>{h.opportunityTitle ?? h.note ?? "—"}</TableCell>
                      <TableCell>{format(new Date(h.createdAt), "MMM d, yyyy")}</TableCell>
                      <TableCell className="tabular-nums">{h.hours}</TableCell>
                      <TableCell className="capitalize text-muted-foreground">
                        {h.source.replace("_", " ")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      {isCurrent ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-foreground">My signups</h2>
          {upcoming.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              You haven&apos;t signed up for anything upcoming.{" "}
              <Link href="/" className="text-primary hover:underline">
                Browse opportunities
              </Link>
              .
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {upcoming.map((s) => (
                <SignupRow key={s.id} signup={s} />
              ))}
            </div>
          )}
        </div>
      ) : null}
    </Container>
  );
}
