import { Skeleton } from "@/components/ui/skeleton";

export default function PaperworkLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[1600px] flex-col gap-5 px-4 pt-6 pb-20 sm:px-6">
      <div><Skeleton className="h-6 w-32" /><Skeleton className="mt-2 h-4 w-[34rem] max-w-full" /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-[28rem]" />
    </div>
  );
}
