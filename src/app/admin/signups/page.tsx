import { Suspense } from "react";
import { db } from "@/lib/data";
import { SignupsView } from "@/components/admin/signups-view";
import { Skeleton } from "@/components/ui/skeleton";

export default async function AdminSignupsPage({
  searchParams,
}: PageProps<"/admin/signups">) {
  const params = await searchParams;
  const raw = params?.opportunityId;
  const requestedId = Array.isArray(raw) ? raw[0] : raw;

  return (
    <Suspense fallback={<SignupsFallback />}>
      <SignupsContent requestedId={requestedId} />
    </Suspense>
  );
}

async function SignupsContent({ requestedId }: { requestedId?: string }) {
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

function SignupsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><Skeleton className="h-7 w-28" /><Skeleton className="h-9 w-64" /></div>
      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]"><Skeleton className="h-96 w-full rounded-xl" /><div className="overflow-hidden rounded-xl border border-border">{Array.from({ length: 8 }).map((_, index) => <Skeleton key={index} className="h-12 w-full rounded-none" />)}</div></div>
    </div>
  );
}
