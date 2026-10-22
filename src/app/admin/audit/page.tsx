import { Suspense } from "react";
import { db } from "@/lib/data";
import { getCachedRoster } from "@/lib/data/admin-cache";
import { planActorNames } from "@/lib/audit-actors";
import { properName } from "@/lib/students";
import { AuditTable } from "@/components/admin/audit-table";
import { auditTimeLabel } from "./audit-time";
import { Skeleton } from "@/components/ui/skeleton";

// An audit row stores its actor as an email, because at write time that is the
// only identifier guaranteed to exist and stay stable. Reading it back, a
// column of "atran12@students.esuhsd.org" is both unreadable and more of a
// student's address on screen than this page needs — so resolve emails to
// names here, once, and let the table render the person.
//
// Two sources, cheapest first: the cached roster covers every student in a
// single read the dashboard has usually warmed already, and the few actors it
// cannot know (the ASB advisor and the other admins, the Gatsby bot) get their own
// lookup. planActorNames() decides which are which, deduped and capped.
export default function AdminAuditPage() {
  return (
    <Suspense fallback={<AuditFallback />}>
      <AuditContent />
    </Suspense>
  );
}

async function AuditContent() {
  const [events, roster] = await Promise.all([db.listAudit(200), getCachedRoster()]);
  const { names, lookup } = planActorNames(events.map((e) => e.actor), roster);

  // Only `.name` crosses to the client: an Account also carries passwordHash.
  // A lookup that fails leaves that actor as its email rather than failing the
  // page — an audit log that does not render is worse than one showing emails.
  const accounts = await Promise.all(lookup.map((email) => db.getAccount(email).catch(() => null)));
  for (const account of accounts) {
    if (account?.name) names[account.email.trim().toLowerCase()] = properName(account.name);
  }

  const now = new Date();
  const timeLabels = Object.fromEntries(events.map((e) => [e.id, auditTimeLabel(e.at, now)]));

  return <AuditTable events={events} actorNames={names} timeLabels={timeLabels} />;
}

function AuditFallback() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3"><Skeleton className="h-7 w-24" /><Skeleton className="h-9 w-40" /></div>
      <div className="overflow-hidden rounded-xl border border-border">{Array.from({ length: 10 }).map((_, index) => <Skeleton key={index} className="h-12 w-full rounded-none" />)}</div>
    </div>
  );
}
