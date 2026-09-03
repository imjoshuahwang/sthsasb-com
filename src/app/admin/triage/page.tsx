import { Suspense } from "react";
import { db } from "@/lib/data";
import { getCachedTriageCards } from "@/lib/data/admin-cache";
import { TriageDeck } from "@/components/admin/triage-deck";
import { TriageGestures } from "@/components/admin/triage-gestures";
import { TriageHistoryPanel } from "@/components/admin/triage-history-panel";
import { PageHeader } from "@/components/shell/page-header";
import type { ClubSubmission } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";

// Freshmen flood similarly-named clubs most years ("Key Club" / "Key Club
// International", "Book Club" / "STHS Book Club") — this is a deliberately
// simple case-insensitive substring check, not real fuzzy matching. It only
// needs to catch the obvious case and surface it to whoever's triaging.
function normalizeClubName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\bclub\b/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isCloseClubMatch(a: string, b: string): boolean {
  const na = normalizeClubName(a);
  const nb = normalizeClubName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na));
}

/** One hint per pending club that closely matches some other filing (pending
 *  or already-reviewed) — surfaced on the club_review triage card. */
function findClubDuplicateHints(clubs: ClubSubmission[]): string[] {
  const pending = clubs.filter((c) => c.reviewStatus === "pending");
  const hints: string[] = [];
  for (const p of pending) {
    const match = clubs.find((c) => c.id !== p.id && isCloseClubMatch(c.clubName, p.clubName));
    if (match) {
      const matchDescriptor = match.reviewStatus === "pending" ? "another pending filing" : "an existing club";
      hints.push(`"${p.clubName}" looks similar to ${matchDescriptor}: "${match.clubName}" — possible duplicate.`);
    }
  }
  return hints;
}

export default function AdminTriagePage() {
  const cardsPromise = getCachedTriageCards();
  const clubsPromise = db.listClubForms();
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
          <TriageContent cardsPromise={cardsPromise} clubsPromise={clubsPromise} />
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

async function TriageContent({
  cardsPromise,
  clubsPromise,
}: {
  cardsPromise: ReturnType<typeof getCachedTriageCards>;
  clubsPromise: ReturnType<typeof db.listClubForms>;
}) {
  const [cards, clubs] = await Promise.all([cardsPromise, clubsPromise]);
  const clubDuplicateHints = findClubDuplicateHints(clubs);
  return (
    <TriageDeck initialCards={cards} clubDuplicateHints={clubDuplicateHints} />
  );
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
