import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { OpportunityBoard } from "@/components/cards/opportunity-board";
import { db } from "@/lib/data";
import { getCachedActiveAnnouncements, getCachedPublicBoard } from "@/lib/data/public-cache";
import { getSession } from "@/lib/auth";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import { HoursProgress, NextShift, nextShiftOf } from "@/components/hours-progress";
import { hoursGoalOf } from "@/lib/data/core/school-calendar";
import { gradeBandsOf, gradeForecastLine } from "@/lib/data/core/grade-forecast";
import { PaceLine } from "@/components/pace-line";
import { gradingPeriodsOf } from "@/lib/data/core/pace-line";
import { currentPeriod, hoursInPeriod } from "@/lib/data/core/pace-line";
import { rankShifts } from "@/lib/data/core/rank-shifts";
import { BestNextShift } from "@/components/student/best-next-shift";
import { schoolDateOf } from "@/lib/opportunities/schedule";
import { loadStudentStreak } from "@/lib/student-streak";
import { StreakLine } from "@/components/streak-line";
import { GoalCelebration } from "@/components/goal-celebration";
import { MyTableSection } from "@/components/student/my-table-cards";
import { CrewCard } from "@/components/student/crew-card";
import { OpportunityMessageBanner } from "@/components/student/opportunity-message-banner";

export default async function Home() {
  // Start the public board before resolving the session. A student-specific
  // read can then overlap the board cache miss instead of waiting behind it.
  const boardPromise = getCachedPublicBoard();
  const session = await getSession();

  // A returning student whose account predates register-wizard.tsx (see
  // src/proxy.ts for the full explanation): redirect here directly rather
  // than relying solely on Proxy to catch the next request, so the address
  // bar lands on /welcome correctly even when Home was reached via a
  // client-side transition (Proxy redirecting THAT kind of request has been
  // observed to update rendered content without updating the URL bar).
  //
  // `session.profileComplete` comes straight off the v2 session cookie (see
  // src/lib/auth/session.ts) — no DB call needed. It's only `undefined` for
  // a v1 cookie that predates that field, in which case we fall back to the
  // real check, same as src/proxy.ts does.
  if (session?.role === "student") {
    const hasProfile = session.profileComplete !== undefined
      ? session.profileComplete
      : !!(await db.getStudentProfile(session.email));
    if (!hasProfile) redirect("/welcome");
  }

  // Only the signed-in student's own signups — never another student's.
  const studentDataPromise = session?.role === "student"
    ? Promise.all([
      db.listSignupsForStudent(session.email),
      db.listStudentMessages(session.email),
      getCachedActiveAnnouncements(),
      db.getHours(session.email),
      db.getSettings(),
      db.getMyCrews(session.email),
      db.getSignupGrade(session.email),
      db.getSlipStatus(session.email),
    ])
    : Promise.resolve([[], [], [], { entries: [], total: 0 }, {}, [], null, false] as [never[], never[], never[], { entries: never[]; total: number }, Record<string, never>, never[], null, false]);
  const [board, [mySignups, messages, announcements, hours, settings, myCrews, signupGrade, slipOnFile]] = await Promise.all([
    boardPromise,
    studentDataPromise,
  ]);
  const { opportunities, eventNames } = board;
  const mine = Object.fromEntries(mySignups.map((s) => [s.opportunityId, s]));

  // This Server Component renders per request, so reading the clock here is
  // safe — it can't go stale inside a cached render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const buckets = bucketOpportunities(opportunities, Date.now());

  const isStudent = session?.role === "student";
  const gradeLine = isStudent ? gradeForecastLine(hours.total, gradeBandsOf(settings)) : null;
  // eslint-disable-next-line react-hooks/purity -- per-request render, see above
  const nextShift = isStudent ? nextShiftOf(mySignups, Date.now()) : null;
  // eslint-disable-next-line react-hooks/purity -- per-request render, see above
  const streak = isStudent ? await loadStudentStreak(mySignups, Date.now()) : null;
  const goal = hoursGoalOf(settings);
  const today = schoolDateOf(new Date());
  const periods = gradingPeriodsOf(settings);
  const current = currentPeriod(periods, today);
  const gap = current && current.period.closes_on >= today
    ? Math.max(0, current.period.target_hours - hoursInPeriod(hours.entries, current.start, current.period.closes_on))
    : null;
  const eligibleEvents = gap && !slipOnFile
    ? await db.getEventsByIds([...new Set(opportunities.map((shift) => shift.eventId))])
    : [];
  const slipRequired = new Set(eligibleEvents.filter((event) => event.requiresSlip).map((event) => event.id));
  // eslint-disable-next-line react-hooks/purity -- per-request server render, as with buckets above
  const recommendationNow = Date.now();
  const ranked = gap !== null && signupGrade ? rankShifts(signupGrade,
    opportunities.filter((shift) => {
      const day = schoolDateOf(shift.startsAt);
      return !slipRequired.has(shift.eventId) && current
        && (current.start === null || day >= current.start) && day <= current.period.closes_on;
    }),
    mySignups.map((signup) => ({ ...signup.opportunity, id: signup.opportunityId })), gap, recommendationNow) : [];

  return (
    <Container className="flex flex-col gap-6 py-10">
      {isStudent ? (
        <div className="flex flex-col gap-4">
          <HoursProgress total={hours.total} goal={goal}>
            <PaceLine periods={gradingPeriodsOf(settings)} entries={hours.entries} />
            {gradeLine ? <p>{gradeLine}</p> : null}
            {streak && streak.weeks > 0 ? <StreakLine weeks={streak.weeks} pickItBackUp={streak.pickItBackUp} /> : null}
            <GoalCelebration total={hours.total} goal={goal} />
          </HoursProgress>
          {nextShift ? <NextShift signup={nextShift} /> : null}
          {gap !== null ? <BestNextShift shifts={ranked} gap={gap} /> : null}
          <CrewCard crews={myCrews} />
        </div>
      ) : null}
      <header className="flex flex-col gap-3">
        <p className="label text-muted-foreground">Santa Teresa High School ASB</p>
        <h1 className="max-w-2xl text-4xl font-light leading-tight tracking-tight text-foreground sm:text-5xl">
          Opportunities
        </h1>
        <p className="max-w-xl text-base text-muted-foreground">
          Pick a shift, tap Sign Up, and earn service hours.
        </p>
      </header>
      {session?.role === "student" ? <MyTableSection email={session.email} /> : null}
      {session?.role === "student" ? <OpportunityMessageBanner messages={messages} announcements={announcements} /> : null}
      <div id="board" className="scroll-mt-4">
        <OpportunityBoard
          buckets={buckets}
          hasSession={!!session}
          mySignups={mine}
          eventNames={eventNames}
        />
      </div>
    </Container>
  );
}
