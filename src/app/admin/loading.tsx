import { Skeleton } from "@/components/ui/skeleton";

export default function AdminLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 pt-6 pb-20 sm:px-6">
      <div><Skeleton className="h-6 w-44" /><Skeleton className="mt-2 h-4 w-96 max-w-full" /></div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
      <Skeleton className="h-40" />
      <Skeleton className="h-64" />
    </div>
  );
}
