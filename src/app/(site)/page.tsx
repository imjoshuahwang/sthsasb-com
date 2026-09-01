import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { OpportunityBoard } from "@/components/cards/opportunity-board";
import { db } from "@/lib/data";
import { getCachedPublicOpportunities } from "@/lib/data/public-cache";
import { getSession } from "@/lib/auth";
import { bucketOpportunities } from "@/lib/opportunity-buckets";
import type { OpportunityWithCounts } from "@/lib/types";

/** eventId -> event name for the events that have 2+ shifts in `onBoard`.
 *  Returns {} without touching the database when none do. */
async function eventNamesForMultiShiftEvents(
  onBoard: OpportunityWithCounts[],
): Promise<Record<string, string>> {
  const counts = new Map<string, number>();
  for (const o of onBoard) counts.set(o.eventId, (counts.get(o.eventId) ?? 0) + 1);
  const multi = new Set([...counts].filter(([, n]) => n > 1).map(([id]) => id));
  if (multi.size === 0) return {};
  const plans = await db.listEventPlans();
  return Object.fromEntries(
    plans.filter((p) => multi.has(p.event.id)).map((p) => [p.event.id, p.event.name]),
  );
}

export default async function Home() {
  const [opportunities, session] = await Promise.all([getCachedPublicOpportunities(), getSession()]);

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
  const mySignups = session ? await db.listSignupsForStudent(session.email) : [];
  const mine = Object.fromEntries(mySignups.map((s) => [s.opportunityId, s]));

  // This Server Component renders per request, so reading the clock here is
  // safe — it can't go stale inside a cached render.
  // eslint-disable-next-line react-hooks/purity -- see comment above
  const buckets = bucketOpportunities(opportunities, Date.now());

  // Parent-event names, but ONLY when the board actually has an event with
  // more than one shift on it. Every legacy event is single-shift, so on a
  // board of legacy rows this check is a Map scan and the extra read never
  // happens — the common case doesn't pay for the rare one.
  const eventNames = await eventNamesForMultiShiftEvents(buckets.active);

  return (
    <Container className="flex flex-col gap-5 py-8">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">Opportunities</h1>
      <OpportunityBoard
        buckets={buckets}
        hasSession={!!session}
        mySignups={mine}
        eventNames={eventNames}
      />
    </Container>
  );
}
