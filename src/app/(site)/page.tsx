import { redirect } from "next/navigation";
import Link from "next/link";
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
    ])
    : Promise.resolve([[], [], [], { entries: [], total: 0 }, {}, []] as [never[], never[], never[], { entries: never[]; total: number }, Record<string, never>, never[]]);
  const [board, [mySignups, messages, announcements, hours, settings, myCrews]] = await Promise.all([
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
        {isStudent ? <Link href="/today" className="w-fit text-sm text-primary underline-offset-4 hover:underline">Today at lunch</Link> : null}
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
