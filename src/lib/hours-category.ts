// Where hours came from, in the four buckets Mr. Pham actually thinks in.
// Some graduation and NHS requirements distinguish service type; today that
// question has no answer faster than reading every opportunity title by eye.
//
// This is inferred, not stored — the same shape-discipline trade-off as
// clubs.ts's accountKind(): an opportunity's title and location already say
// what kind of shift it is, so a label on every Opportunity would just be a
// second copy of a title that already exists (and could drift from it).
// The trade-off is real: a title with no matching keyword resolves to
// "other" rather than a wrong guess.

export type HoursCategory = "athletics" | "dances" | "clubs" | "office";

export const HOURS_CATEGORY_LABEL: Record<HoursCategory | "other", string> = {
  athletics: "Athletics",
  dances: "Dances & socials",
  clubs: "Clubs",
  office: "Office & ASB ops",
  other: "Other",
};

const ATHLETIC_WORDS = [
  "game", "concession", "football", "water polo", "basketball", "soccer",
  "volleyball", "wrestling", "track", "cross country", "swim", "tennis",
  "golf", "baseball", "softball", "lacrosse", "pep rally", "spirit",
];
const DANCE_WORDS = ["dance", "hoco", "homecoming", "prom", "formal", "social"];
const CLUB_WORDS = ["club rush", "club fair", "activation", "club info"];
const OFFICE_WORDS = [
  "office", "storage", "inventory", "registration", "orientation",
  "back-to-school", "welcome week", "after-school help", "banner", "setup",
  "cleanup", "supplies", "front desk",
];

function matches(haystack: string, words: string[]): boolean {
  return words.some((w) => haystack.includes(w));
}

/** Classifies one hours entry from whatever text it carries — an opportunity title first, a manual-adjustment note otherwise. */
export function categorizeHours(opportunityTitle: string | null | undefined, note?: string | null): HoursCategory | "other" {
  const text = `${opportunityTitle ?? ""} ${note ?? ""}`.toLowerCase();
  if (!text.trim()) return "other";
  if (matches(text, DANCE_WORDS)) return "dances";
  if (matches(text, ATHLETIC_WORDS)) return "athletics";
  if (matches(text, CLUB_WORDS)) return "clubs";
  if (matches(text, OFFICE_WORDS)) return "office";
  return "other";
}
