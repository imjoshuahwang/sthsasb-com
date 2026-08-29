import { db } from "@/lib/data";
import { TriageDeck } from "@/components/admin/triage-deck";
import type { ClubSubmission } from "@/lib/types";

export const dynamic = "force-dynamic";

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
  const [cards, clubs] = await Promise.all([db.listTriageCards(), db.listClubForms()]);
  const clubDuplicateHints = findClubDuplicateHints(clubs);
  return (
    <div className="mx-auto w-full max-w-xl">
      <TriageDeck initialCards={cards} clubDuplicateHints={clubDuplicateHints} />
    </div>
  );
}
