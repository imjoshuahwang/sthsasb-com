import { redirect } from "next/navigation";
import Link from "next/link";
import { EmptyState } from "@/components/shell/empty-state";
import { schoolMonthDayYear } from "@/lib/school-format";
import { Container } from "@/components/shell/container";
import { db } from "@/lib/data";
import { hoursGoalOf } from "@/lib/data/core/school-calendar";
import { weeklyStreak } from "@/lib/data/core/streak";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import { StreakLine } from "@/components/streak-line";
import { GoalCelebration } from "@/components/goal-celebration";
import { getSession } from "@/lib/auth";
import { HistoricalBadge } from "@/components/historical-badge";
import { BonusBadge, formatHoursNumber, parseBonusNote } from "@/components/cards/bonus-badge";
import { HoursProgress } from "./hours-progress";
import { SignupRow } from "./signup-row";
import { RequestHoursForm } from "./request-hours-form";
import { sourceLabel } from "@/lib/my-hours";

export default async function MyHoursPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/me");

  const [{ entries, total }, mySignups, myRequests, settings] = await Promise.all([
    db.getHours(session.email),
    db.listSignupsForStudent(session.email),
    db.listHoursRequests({ studentEmail: session.email }),
    db.getSettings(),
  ]);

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

  // Forgiving weeks-in-a-row, derived from attended signups. Shifts worth no
  // hours (LTAs) never count. Social only: nothing here touches hours.
  const attendedDays = mySignups
    .filter((s) => s.attended === true && s.opportunity.hoursValue > 0)
    .map((s) => schoolDateOf(s.opportunity.startsAt))
    .sort();
  const today = schoolDateOf(new Date(now));
  const schoolDays = attendedDays.length > 0 ? await db.listSchoolDays(attendedDays[0], today) : [];
  const streak = weeklyStreak({ attended: attendedDays, schoolDays, today });
  const goal = hoursGoalOf(settings);

  return (
    <Container className="flex flex-col gap-10 py-10">
      <h1 className="text-2xl">My Hours</h1>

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

      <section className="flex flex-col gap-2">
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
    </Container>
  );
}
