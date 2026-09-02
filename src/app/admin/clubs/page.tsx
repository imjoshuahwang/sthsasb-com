import { Suspense } from "react";
import { db } from "@/lib/data";
import { AdminClubsTable } from "@/components/admin/clubs-table";
import { Skeleton } from "@/components/ui/skeleton";

export default function AdminClubsPage() {
  return (
    <Suspense fallback={<ClubsFallback />}>
      <ClubsContent />
    </Suspense>
  );
}

async function ClubsContent() {
  const clubs = await db.listClubForms();
  return <AdminClubsTable clubs={clubs} />;
}

function ClubsFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-7 w-28" />
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        {Array.from({ length: 7 }).map((_, index) => <Skeleton key={index} className="h-12 w-full rounded-none" />)}
      </div>
    </div>
  );
}
