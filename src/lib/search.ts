// Roster search that behaves the way Mr. Pham talks.
//
// He does not think in column filters — he thinks "seniors in 5th with no
// hours" and "who are the freshman officers". So the search box parses that
// sentence into facets (grade, period, officer, zero-hours, club, recency) and
// applies whatever's left over as a fuzzy name match. Everything runs locally:
// no model call, no latency, and no way for a rate limit to break the roster.
// Gatsby can answer the same questions in prose, but the roster must work when
// Gatsby is switched off.

export interface SearchFacets {
  grades: number[];
  periods: number[];
  officersOnly: boolean;
  zeroHoursOnly: boolean;
  hasHoursOnly: boolean;
  clubs: string[];
  /** "signed up in the last N days" — from "recent" / "this week" / "lately". */
  activeWithinDays: number | null;
  /** "hasn't signed up in N days" — from "stale" / "inactive" / "hasn't signed up". */
  inactiveForDays: number | null;
  /** Whatever the parser could not claim, used for the fuzzy name pass. */
  text: string;
}

const GRADE_WORDS: Record<string, number> = {
  freshman: 9, freshmen: 9, frosh: 9, "9th": 9, "9": 9, ninth: 9,
  sophomore: 10, sophomores: 10, soph: 10, "10th": 10, "10": 10, tenth: 10,
  junior: 11, juniors: 11, "11th": 11, "11": 11, eleventh: 11,
  senior: 12, seniors: 12, "12th": 12, "12": 12, twelfth: 12,
};

const OFFICER_WORDS = ["officer", "officers", "president", "vp", "secretary", "treasurer", "commissioner", "exec", "council", "cabinet", "leadership"];
const ZERO_WORDS = ["zero", "no hours", "0 hours", "none", "nothing", "unlogged", "hasn't earned", "havent earned", "never earned"];
const HAS_WORDS = ["with hours", "has hours", "earned", "logged"];
const RECENT_WORDS = ["recent", "recently", "lately", "this week", "active"];
const STALE_WORDS = ["stale", "inactive", "hasn't signed up", "havent signed up", "ghost", "dropped off", "missing"];

/** Extract facets from a free-text query. Anything unclaimed becomes `text`. */
export function parseQuery(raw: string): SearchFacets {
  const q = raw.toLowerCase();
  const facets: SearchFacets = {
    grades: [], periods: [], officersOnly: false, zeroHoursOnly: false,
    hasHoursOnly: false, clubs: [], activeWithinDays: null, inactiveForDays: null, text: "",
  };
  let rest = q;

  const claim = (re: RegExp) => {
    let hit = false;
    rest = rest.replace(re, () => { hit = true; return " "; });
    return hit;
  };

  // Explicit facets first: grade:12, period:5, p5, 5th period.
  rest = rest.replace(/\bgrade:\s*(\d{1,2})\b/g, (_, d) => { facets.grades.push(Number(d)); return " "; });
  rest = rest.replace(/\bperiod:\s*(\d)\b/g, (_, d) => { facets.periods.push(Number(d)); return " "; });
  rest = rest.replace(/\b(\d)(?:st|nd|rd|th)?\s*period\b/g, (_, d) => { facets.periods.push(Number(d)); return " "; });
  rest = rest.replace(/\bp(\d)\b/g, (_, d) => { facets.periods.push(Number(d)); return " "; });

  for (const [word, grade] of Object.entries(GRADE_WORDS)) {
    // Bare digits only count as a grade when they read like one ("12th",
    // "grade 12") — a lone "12" is far more likely to be part of an email.
    if (/^\d+$/.test(word)) continue;
    if (claim(new RegExp(`\\b${word}\\b`, "g"))) facets.grades.push(grade);
  }
  rest = rest.replace(/\bgrade\s+(\d{1,2})\b/g, (_, d) => { facets.grades.push(Number(d)); return " "; });

  // A bare ordinal left over after grade words have taken their turn is a
  // period: 9th-12th were already claimed as grades above, so anything in 1-8
  // that survives is "in 5th", which nobody says about a grade level.
  rest = rest.replace(/\b([1-8])(?:st|nd|rd|th)\b/g, (_, d) => { facets.periods.push(Number(d)); return " "; });

  if (OFFICER_WORDS.some((w) => claim(new RegExp(`\\b${w}\\b`, "g")))) facets.officersOnly = true;
  if (ZERO_WORDS.some((w) => claim(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g")))) facets.zeroHoursOnly = true;
  if (!facets.zeroHoursOnly && HAS_WORDS.some((w) => claim(new RegExp(w, "g")))) facets.hasHoursOnly = true;
  if (RECENT_WORDS.some((w) => claim(new RegExp(w, "g")))) facets.activeWithinDays = 7;
  if (STALE_WORDS.some((w) => claim(new RegExp(w.replace(/'/g, "'?"), "g")))) facets.inactiveForDays = 21;

  rest = rest.replace(/\bclub:\s*([a-z0-9\- ]+)/g, (_, c: string) => { facets.clubs.push(c.trim()); return " "; });

  facets.grades = [...new Set(facets.grades)].filter((n) => n >= 9 && n <= 12);
  facets.periods = [...new Set(facets.periods)].filter((n) => n >= 1 && n <= 8);
  facets.text = rest.replace(/\b(with|and|who|the|in|are|is|have|has|show|me|all|students?|list|find)\b/g, " ")
    .replace(/\s+/g, " ").trim();
  return facets;
}

/**
 * Subsequence fuzzy score, 0 (no match) to 1 (exact). Consecutive matches and
 * word-start matches score higher, so "jh" ranks "Joshua Hwang" above
 * "Jasper Kaur" and an exact substring always wins.
 */
export function fuzzyScore(haystack: string, needle: string): number {
  if (!needle) return 1;
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (h === n) return 1;
  const idx = h.indexOf(n);
  if (idx === 0) return 0.95;
  if (idx > 0) return 0.85 - Math.min(0.2, idx / 100);

  // Initials: "jh" -> "Joshua Hwang".
  const initials = h.split(/[\s@._-]+/).filter(Boolean).map((w) => w[0]).join("");
  if (initials.startsWith(n)) return 0.8;

  let hi = 0, matched = 0, streak = 0, best = 0;
  for (const ch of n) {
    const found = h.indexOf(ch, hi);
    if (found === -1) return 0;
    streak = found === hi ? streak + 1 : 1;
    best = Math.max(best, streak);
    matched += 1;
    hi = found + 1;
  }
  if (matched < n.length) return 0;
  return Math.min(0.75, 0.35 + (best / n.length) * 0.4);
}

/** Best fuzzy score across several fields (name, email, clubs, officer role). */
export function bestScore(fields: (string | null | undefined)[], needle: string): number {
  let best = 0;
  for (const f of fields) {
    if (!f) continue;
    best = Math.max(best, fuzzyScore(f, needle));
    if (best === 1) break;
  }
  return best;
}

/** A one-line, plain-language echo of what the parser understood. Shown under the box so nobody has to guess. */
export function describeFacets(f: SearchFacets): string {
  const parts: string[] = [];
  if (f.grades.length) parts.push(f.grades.map((gr) => `grade ${gr}`).join(" or "));
  if (f.periods.length) parts.push(f.periods.map((p) => `period ${p}`).join(" or "));
  if (f.officersOnly) parts.push("officers only");
  if (f.zeroHoursOnly) parts.push("zero hours");
  if (f.hasHoursOnly) parts.push("has hours");
  if (f.clubs.length) parts.push(`club ${f.clubs.join(", ")}`);
  if (f.activeWithinDays) parts.push(`signed up in the last ${f.activeWithinDays} days`);
  if (f.inactiveForDays) parts.push(`no signup in ${f.inactiveForDays}+ days`);
  if (f.text) parts.push(`name like "${f.text}"`);
  return parts.length ? parts.join(" · ") : "everyone";
}
