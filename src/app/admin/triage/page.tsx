import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, ArrowUpIcon } from "lucide-react";
import { db } from "@/lib/data";
import { getCachedTriageCards } from "@/lib/data/admin-cache";
import { TriageDeck } from "@/components/admin/triage-deck";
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

/** The gestures the deck answers to, spelled out beside it — the deck itself
 *  only has room for one line of hint under the card. */
const GESTURES = [
  { icon: ArrowRightIcon, label: "Confirm", hint: "swipe right, or click the card" },
  { icon: ArrowLeftIcon, label: "Dismiss", hint: "swipe left, or right-click" },
  { icon: ArrowUpIcon, label: "Snooze", hint: "comes back tomorrow" },
  { icon: ArrowDownIcon, label: "Skip", hint: "back of today's queue" },
];

export default async function AdminTriagePage() {
  const [cards, clubs] = await Promise.all([getCachedTriageCards(), db.listClubForms()]);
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

      {/* The deck takes the width it needs and the legend fills the rest of the
          row, instead of a narrow centred column with dead gutters either side. */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
        <TriageDeck initialCards={cards} clubDuplicateHints={clubDuplicateHints} />

        <aside className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          <h2 className="border-b border-border px-4 py-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Gestures
          </h2>
          <ul className="flex flex-col divide-y divide-border">
            {GESTURES.map(({ icon: Icon, label, hint }) => (
              <li key={label} className="flex items-start gap-2.5 px-4 py-2.5">
                <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm text-foreground">{label}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
