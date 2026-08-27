import { Skeleton } from "@/components/ui/skeleton";

export default function StudentsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 pt-6 pb-20 sm:px-6">
      <div><Skeleton className="h-6 w-28" /><Skeleton className="mt-2 h-4 w-96 max-w-full" /></div>
      <Skeleton className="h-8 w-full max-w-md" />
      <div className="overflow-hidden rounded-xl ring-1 ring-border">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="m-3 h-9" />)}</div>
    </div>
  );
}
