import { db } from "@/lib/data";
import { buildIcs, type IcsEvent } from "@/lib/calendar-feed/ics";
import { hashCalendarToken } from "@/lib/calendar-feed/token";

// Private feed (#205). The URL is the credential: unknown and revoked tokens
// get the same bare 404 so a probe learns nothing, and nothing is cached.
const NOT_FOUND = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token: raw } = await ctx.params;
  const token = raw.replace(/\.ics$/i, "");
  if (!token) return NOT_FOUND();

  const email = await db.findCalendarTokenOwner(hashCalendarToken(token));
  if (!email) return NOT_FOUND();

  const signups = await db.listSignupsForStudent(email);
  const events: IcsEvent[] = signups
    .filter((s) => !s.opportunity.archivedAt && s.opportunity.status !== "archived")
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt))
    .map((s) => ({
      uid: `shift-${s.opportunityId}@sthsasb.com`,
      title: s.slot === "waitlist" ? `${s.opportunity.title} (waitlist)` : s.opportunity.title,
      description: s.opportunity.description,
      location: s.opportunity.location,
      startsAt: s.opportunity.startsAt,
      endsAt: s.opportunity.endsAt,
      status: s.slot === "waitlist" ? "TENTATIVE" : "CONFIRMED",
    }));

  return new Response(buildIcs(events, { name: "Gatsby shifts" }), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="gatsby.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
