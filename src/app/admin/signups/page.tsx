import { Wide, PageHeader } from "@/components/shell/page-header";
import { db } from "@/lib/data";
import { SignupsView } from "@/components/admin/signups-view";
import type { OpportunityWithCounts } from "@/lib/types";

/** Events real students can actually sign up for/show up to — the only pool
 * the auto-picker chooses from. Drafts/scheduled/archived stay pickable by
 * hand but are never the default. */
const GRADABLE_STATUSES = new Set(["open", "closed"]);

/**
 * Pham opens this tab right after an event to grade who showed up — so the
 * default selection should be the event he just ran, not (as before) the
 * single oldest event that was ever created. Prefer the most recently
 * *ended* gradable event; if nothing has ended yet, fall back to the
 * soonest upcoming one.
 */
function pickDefaultOpportunityId(opportunities: OpportunityWithCounts[]): string | undefined {
  const now = Date.now();
  const gradable = opportunities.filter((o) => GRADABLE_STATUSES.has(o.status));

  const ended = gradable.filter((o) => new Date(o.endsAt).getTime() < now);
  if (ended.length > 0) {
    return ended.reduce((latest, o) =>
      new Date(o.endsAt).getTime() > new Date(latest.endsAt).getTime() ? o : latest,
    ).id;
  }

  const upcoming = gradable.filter((o) => new Date(o.endsAt).getTime() >= now);
  if (upcoming.length > 0) {
    return upcoming.reduce((soonest, o) =>
      new Date(o.startsAt).getTime() < new Date(soonest.startsAt).getTime() ? o : soonest,
    ).id;
  }

  return opportunities[0]?.id;
}

export default async function AdminSignupsPage({
  searchParams,
}: PageProps<"/admin/signups">) {
  const params = await searchParams;
  const raw = params?.opportunityId;
  const requestedId = Array.isArray(raw) ? raw[0] : raw;

  const opportunities = await db.listOpportunities({ includeHidden: true });
  const selectedId = requestedId ?? pickDefaultOpportunityId(opportunities);
  const roster = selectedId ? await db.listSignups(selectedId) : [];
  const selectedOpportunity = opportunities.find((o) => o.id === selectedId) ?? null;

  return (
    <Wide className="flex flex-col gap-5">
      <PageHeader
        title="Signups"
        subtitle="One event's roster at a time — confirmed, waitlisted, and who was actually there."
      />
      <SignupsView
        opportunities={opportunities}
        selectedOpportunity={selectedOpportunity}
        roster={roster}
      />
    </Wide>
  );
}
