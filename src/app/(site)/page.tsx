import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { OpportunityBoard } from "@/components/cards/opportunity-board";
import { db } from "@/lib/data";
import { getCachedActiveAnnouncements, getCachedPublicBoard } from "@/lib/data/public-cache";
import { getSession } from "@/lib/auth";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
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
    ])
    : [[], [], []];
  const [board, [mySignups, messages, announcements]] = await Promise.all([
    boardPromise,
    studentDataPromise,
  ]);
  const { opportunities, eventNames } = board;
  const mine = Object.fromEntries(mySignups.map((s) => [s.opportunityId, s]));

  // This Server Component renders per request, so reading the clock here is
  // safe — it can't go stale inside a cached render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const buckets = bucketOpportunities(opportunities, Date.now());

  return (
    <Container className="flex flex-col gap-5 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Opportunities</h1>
      {session?.role === "student" ? <OpportunityMessageBanner messages={messages} announcements={announcements} /> : null}
      <OpportunityBoard
        buckets={buckets}
        hasSession={!!session}
        mySignups={mine}
        eventNames={eventNames}
      />
    </Container>
  );
}
