import { Suspense } from "react";
import { db } from "@/lib/data";
import { getCachedTriageCards } from "@/lib/data/admin-cache";
import { TriageDeck } from "@/components/admin/triage-deck";
import { TriageGestures } from "@/components/admin/triage-gestures";
import { TriageHistoryPanel } from "@/components/admin/triage-history-panel";
import { PageHeader } from "@/components/shell/page-header";
import { Skeleton } from "@/components/ui/skeleton";

export default function AdminTriagePage() {
  const cardsPromise = getCachedTriageCards();
  const historyPromise = db.listTriageHistory();

  return (
    <div className="flex flex-col gap-6">
      <Suspense fallback={<TriageHeaderFallback />}>
        <TriageHeader cardsPromise={cardsPromise} />
      </Suspense>

      {/* The gestures legend is dismissible and remembers that choice, so it
          owns the row layout: with it hidden the deck gets the full width. */}
      <TriageGestures>
        <Suspense fallback={<Skeleton className="h-72 w-full rounded-xl" />}>
          <TriageContent cardsPromise={cardsPromise} />
        </Suspense>
      </TriageGestures>

      <Suspense fallback={<Skeleton className="h-12 w-full rounded-xl" />}>
        <TriageHistory historyPromise={historyPromise} />
      </Suspense>
    </div>
  );
}

async function TriageHeader({ cardsPromise }: { cardsPromise: ReturnType<typeof getCachedTriageCards> }) {
  const cards = await cardsPromise;
  return (
    <PageHeader
      title="Triage"
      subtitle={
        cards.length > 0
          ? `${cards.length} ${cards.length === 1 ? "decision" : "decisions"} waiting. One card at a time.`
          : "Queue clear — nothing needs a decision right now."
      }
    />
  );
}

async function TriageContent({ cardsPromise }: { cardsPromise: ReturnType<typeof getCachedTriageCards> }) {
  return <TriageDeck initialCards={await cardsPromise} />;
}

async function TriageHistory({ historyPromise }: { historyPromise: ReturnType<typeof db.listTriageHistory> }) {
  return <TriageHistoryPanel initialHistory={await historyPromise} />;
}

function TriageHeaderFallback() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-7 w-28" />
      <Skeleton className="h-4 w-72" />
    </div>
  );
}
