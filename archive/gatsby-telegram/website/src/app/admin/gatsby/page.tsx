import { Suspense } from "react";
import { GatsbyManager } from "@/components/admin/gatsby-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { loadGatsbyContentData } from "./load";

export default function GatsbyPage() {
  return (
    <Suspense fallback={<GatsbyFallback />}>
      <GatsbyContent />
    </Suspense>
  );
}

async function GatsbyContent() {
  const { messages, advisorName } = await loadGatsbyContentData();
  return (
    <GatsbyManager
      messages={messages}
      advisorName={advisorName}
      // The key itself never crosses to the client — only whether it exists,
      // so the chat can say "not configured" before someone types into it.
      chatConfigured={Boolean(process.env.OPENROUTER_API_KEY?.trim())}
    />
  );
}

function GatsbyFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3"><Skeleton className="h-7 w-24" /><Skeleton className="h-9 w-28" /></div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]"><Skeleton className="h-96 w-full rounded-xl" /><Skeleton className="h-96 w-full rounded-xl" /></div>
    </div>
  );
}
