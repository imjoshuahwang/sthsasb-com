import { redirect } from "next/navigation";
import Link from "next/link";
import { EmptyState } from "@/components/shell/empty-state";
import { schoolMonthDayYear } from "@/lib/school-format";
import { Container } from "@/components/shell/container";
import { db } from "@/lib/data";
import { pacificToday } from "@/lib/data/core";
import { weekKeyOf } from "@/lib/data/core/tables";
import { addDays } from "@/lib/data/core/lta-plan";
import { LtaPlanCard } from "./lta-plan-card";
import { hoursGoalOf } from "@/lib/data/core/school-calendar";
import { loadStudentStreak } from "@/lib/student-streak";
import { StreakLine } from "@/components/streak-line";
import { GoalCelebration } from "@/components/goal-celebration";
import { getSession } from "@/lib/auth";
import { HistoricalBadge } from "@/components/historical-badge";
import { BonusBadge, formatHoursNumber, parseBonusNote } from "@/components/cards/bonus-badge";
import { HoursProgress } from "./hours-progress";
import { SignupRow } from "./signup-row";
import { RequestHoursForm } from "./request-hours-form";
import { CalendarFeed } from "./calendar-feed";
import { RecapCard } from "./recap-card";
import { sourceLabel } from "@/lib/my-hours";
import { ReflectionPrompt } from "@/components/student/reflection-prompt";

export default async function MyHoursPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/me");

  const [{ entries, total }, mySignups, myRequests, settings, feedInfo, recap] = await Promise.all([
    db.getHours(session.email),
    db.listSignupsForStudent(session.email),
    db.listHoursRequests({ studentEmail: session.email }),
    db.getSettings(),
    db.getCalendarTokenInfo(session.email),
    db.recapSince(session.email),
  ]);
  const today = pacificToday();
  const week = weekKeyOf(today);
  const [currentPlan, previousPlan, nextSlot] = await Promise.all([
    db.getLtaPlan(session.email, week, today),
    db.getLtaPlan(session.email, addDays(week, -7), today),
    db.getNextLtaForMember(session.email, today),
  ]);
  const nextPlan = nextSlot && nextSlot.weekStart !== week
    ? await db.getLtaPlan(session.email, nextSlot.weekStart, today) : null;
  const planCards = [nextPlan, currentPlan ?? previousPlan].filter((entry) => entry !== null);
  // Read the recap first, then stamp: the session guard keeps the stamp put
  // while anything is unseen, so a reload or second tab still shows the card.
  await db.markSeen(session.email);

  // This Server Component runs fresh per request (no "use cache" on this
  // route), so reading the current time here is safe — it can't go stale
  // the way it would inside a cached/memoized render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const now = Date.now();
  const upcoming = mySignups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() >= now)
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt));

  // `total` already includes bonus hours — the backend adds base + bonus into
  // one entry (mock.ts / supabase.ts setAttendance) and records the split in
  // the note. This only re-reads that note to say how much of the total came
  // from bonuses; it never adds anything on top. Zero when nothing was a
  // bonus shift, in which case nothing renders.
  const bonusEarned = entries.reduce((sum, h) => sum + (parseBonusNote(h.note)?.bonus ?? 0), 0);

  const dateOf = schoolMonthDayYear;

  const streak = await loadStudentStreak(mySignups, now);
  const goal = hoursGoalOf(settings);

  return (
    <Container className="flex flex-col gap-10 py-10">
      <h1 className="text-2xl">My Hours</h1>

      <RecapCard since={recap.since} lines={recap.lines} />
      {planCards.map((entry) => <LtaPlanCard key={`${entry.tableId}-${entry.weekStart}`} entry={entry} today={today} />)}

      <section className="flex flex-col gap-3">
        <HoursProgress total={total} goal={goal} />
        {streak.weeks > 0 ? (
          <div className="text-sm text-muted-foreground">
            <StreakLine weeks={streak.weeks} pickItBackUp={streak.pickItBackUp} />
          </div>
        ) : null}
        <GoalCelebration total={total} goal={goal} />
        {bonusEarned > 0 ? (
          <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <BonusBadge bonusHours={bonusEarned} />
            <span>of your {formatHoursNumber(total)} hours came from bonus shifts.</span>
          </p>
        ) : null}
      </section>

      <ReflectionPrompt signups={mySignups} now={now} />

      <RequestHoursForm />

      {myRequests.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="label text-muted-foreground">My requests</h2>
          <ul className="divide-y divide-border border-y border-border">
            {myRequests.map((r) => (
              <li key={r.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-sm break-words text-foreground">{r.justification}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatHoursNumber(r.hours)}h · requested {dateOf(r.createdAt)}
                    {r.resolvedAt ? ` · ${r.status} ${dateOf(r.resolvedAt)}` : ""}
                  </p>
                </div>
                <span className="label text-muted-foreground capitalize">{r.status}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section id="history" className="flex flex-col gap-2">
        <h2 className="label text-muted-foreground">Hours history</h2>
        {entries.length === 0 ? (
          <EmptyState
            title="No hours yet"
          />
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {entries.map((h) => {
              const split = parseBonusNote(h.note);
              return (
                <li key={h.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm text-foreground">
                      {h.opportunityTitle ?? h.note ?? "Hours entry"}
                      {h.historical ? <HistoricalBadge /> : null}
                      {split ? <BonusBadge bonusHours={split.bonus} /> : null}
                    </p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {dateOf(h.createdAt)} · {sourceLabel(h.source)}
                    </p>
                  </div>
                  <p className="text-right text-sm whitespace-nowrap text-foreground">
                    {formatHoursNumber(h.hours)}h
                    {split ? (
                      <span className="block text-xs text-muted-foreground">
                        {formatHoursNumber(split.base)} + {formatHoursNumber(split.bonus)} bonus
                      </span>
                    ) : null}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="label text-muted-foreground">My signups</h2>
        {upcoming.length === 0 ? (
          <EmptyState
            title="Nothing coming up"
            action={
              <Link href="/" className="text-sm text-foreground underline underline-offset-2 hover:no-underline">
                Browse opportunities
              </Link>
            }
          />
        ) : (
          <div className="divide-y divide-border border-y border-border">
            {upcoming.map((s) => (
              <SignupRow key={s.id} signup={s} />
            ))}
          </div>
        )}
      </section>

      <CalendarFeed hasLink={feedInfo !== null} />
    </Container>
  );
}
