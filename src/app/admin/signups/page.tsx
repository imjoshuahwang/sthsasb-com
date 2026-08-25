import { db } from "@/lib/data";
import { SignupsView } from "@/components/admin/signups-view";

export default async function AdminSignupsPage({
  searchParams,
}: PageProps<"/admin/signups">) {
  const params = await searchParams;
  const raw = params?.opportunityId;
  const requestedId = Array.isArray(raw) ? raw[0] : raw;

  const opportunities = await db.listOpportunities({ includeHidden: true });
  const selectedId = requestedId ?? opportunities[0]?.id;
  const roster = selectedId ? await db.listSignups(selectedId) : [];
  const selectedOpportunity = opportunities.find((o) => o.id === selectedId) ?? null;

  return (
    <SignupsView
      opportunities={opportunities}
      selectedOpportunity={selectedOpportunity}
      roster={roster}
    />
  );
}
