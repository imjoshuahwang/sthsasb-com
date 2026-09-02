import { db } from "@/lib/data";
import { getCachedTriageCards } from "@/lib/data/admin-cache";
import { TriageDeck } from "@/components/admin/triage-deck";
import { TriageGestures } from "@/components/admin/triage-gestures";
import { TriageHistoryPanel } from "@/components/admin/triage-history-panel";
import { PageHeader } from "@/components/shell/page-header";
import type { ClubSubmission } from "@/lib/types";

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

export default async function AdminTriagePage() {
  const [cards, clubs, history] = await Promise.all([
    getCachedTriageCards(), db.listClubForms(), db.listTriageHistory(),
  ]);
  const clubDuplicateHints = findClubDuplicateHints(clubs);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Triage"
        subtitle={
          cards.length > 0
            ? `${cards.length} ${cards.length === 1 ? "decision" : "decisions"} waiting. One card at a time.`
            : "Queue clear — nothing needs a decision right now."
        }
      />

      {/* The gestures legend is dismissible and remembers that choice, so it
          owns the row layout: with it hidden the deck gets the full width. */}
      <TriageGestures>
        <TriageDeck initialCards={cards} clubDuplicateHints={clubDuplicateHints} />
      </TriageGestures>

      <TriageHistoryPanel initialHistory={history} />
    </div>
  );
}
