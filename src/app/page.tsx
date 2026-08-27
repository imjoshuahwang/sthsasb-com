import { Container } from "@/components/shell/container";
import { OpportunityCard } from "@/components/cards/opportunity-card";
import { LeaderboardPanel } from "@/components/student/leaderboard-panel";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { currentSemester } from "@/lib/semester";

export default async function Home() {
  const semester = currentSemester();
  const [opportunities, leaderboard, session] = await Promise.all([
    db.listOpportunities(),
    db.leaderboard({ startsAt: semester.startsAt, endsAt: semester.endsAt }),
    getSession(),
  ]);

  // Only the signed-in student's own signups — never another student's.
  const mySignups = session ? await db.listSignupsForStudent(session.email) : [];
  const mySignupByOpportunity = new Map(mySignups.map((s) => [s.opportunityId, s]));

  return (
    <Container
      className={
        session
          ? "grid gap-8 py-10 lg:grid-cols-[1fr_280px] lg:items-start"
          : "flex flex-col gap-8 py-10"
      }
    >
      <div className="flex flex-col gap-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Opportunities</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign up for ASB volunteer shifts and events. Tap a card for details.
          </p>
        </div>

        {opportunities.length === 0 ? (
          <p className="text-sm text-muted-foreground">No opportunities posted yet — check back soon.</p>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {opportunities.map((opportunity) => (
              <OpportunityCard
                key={opportunity.id}
                opportunity={opportunity}
                hasSession={!!session}
                existingSignup={mySignupByOpportunity.get(opportunity.id) ?? null}
                returnTo="/"
              />
            ))}
          </div>
        )}
      </div>

      {/* Names + hours are only for signed-in students — never shown to anonymous visitors. */}
      {session ? <LeaderboardPanel leaderboard={leaderboard} semesterLabel={semester.label} /> : null}
    </Container>
  );
}
