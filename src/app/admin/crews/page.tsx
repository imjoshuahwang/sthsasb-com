import { Suspense } from "react";
import { CrewsView } from "@/components/admin/crews-view";
import { Skeleton } from "@/components/ui/skeleton";
import { db } from "@/lib/data";

export default function AdminCrewsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-base font-medium text-foreground">Crews</h1>
      <Suspense fallback={<Skeleton className="h-48 w-full rounded-xl" />}>
        <CrewsContent />
      </Suspense>
    </div>
  );
}

async function CrewsContent() {
  const crews = await db.listCrews();
  const rows = await Promise.all(
    crews.map(async (crew) => {
      const [members, practices] = await Promise.all([db.listCrewMembers(crew.id), db.listCrewPractices(crew.id)]);
      return { crew, members, practices };
    }),
  );
  return <CrewsView rows={rows} />;
}
