import { Suspense } from "react";
import { db } from "@/lib/data";
import { adminEmails, getSession } from "@/lib/auth";
import { GatsbyManager } from "@/components/admin/gatsby-manager";
import { Skeleton } from "@/components/ui/skeleton";

export default function GatsbyPage() {
  return (
    <Suspense fallback={<GatsbyFallback />}>
      <GatsbyContent />
    </Suspense>
  );
}

async function GatsbyContent() {
  const [messages, session] = await Promise.all([
    db.listMessages(),
    getSession(),
  ]);
  // The "advisor" message channel used to hardcode "Mr. Pham" — wrong for any
  // staff member signed in who isn't Pham, and stale the moment the district
  // changes who ADMIN_EMAILS points at. Resolve it from whoever the primary
  // admin account actually is instead.
  const [primaryAdminEmail] = adminEmails();
  const primaryAdmin = primaryAdminEmail ? await db.getAccount(primaryAdminEmail) : null;
  // If the primary admin is the one viewing, "Message <own name>" reads as
  // messaging yourself — use a generic label instead of the derived name.
  const viewerIsPrimaryAdmin = !!session && session.email === primaryAdminEmail;
  const advisorName = viewerIsPrimaryAdmin ? "Team notes" : primaryAdmin?.name || "Advisor";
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
