/** A local-only, normalized search index for an already-authorized roster. */
export type StudentSearchable = { name: string; email: string };

export type RosterSearchMatch<T extends StudentSearchable> = {
  item: T;
  /** Lower ranks are stronger: exact, prefix, substring, then typo match. */
  rank: 0 | 1 | 2 | 3;
  distance: number;
};

type IndexedRosterRow<T extends StudentSearchable> = {
  item: T;
  normalizedName: string;
  normalizedEmail: string;
  stableName: string;
  position: number;
};

export type RosterIndex<T extends StudentSearchable> = IndexedRosterRow<T>[];

/** Keep keyboard focus and aria-activedescendant within rendered options. */
export const ROSTER_SEARCH_VISIBLE_LIMIT = 7;

export function visibleRosterSearchResults<T extends StudentSearchable>(
  matches: readonly RosterSearchMatch<T>[],
): RosterSearchMatch<T>[] {
  return matches.slice(0, ROSTER_SEARCH_VISIBLE_LIMIT);
}

export function normalizeRosterSearchText(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}@._+-]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function createRosterIndex<T extends StudentSearchable>(roster: readonly T[]): RosterIndex<T> {
  return roster.map((item, position) => ({
    item,
    normalizedName: normalizeRosterSearchText(item.name),
    normalizedEmail: normalizeRosterSearchText(item.email),
    stableName: normalizeRosterSearchText(item.name),
    position,
  }));
}

/**
 * Bounded Damerau-Levenshtein distance. Adjacent transposition is a single
 * edit, so `Myaa` can still find `Maya`; the bound keeps each keystroke cheap.
 */
export function boundedDamerauLevenshtein(a: string, b: string, limit: number): number {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previousPrevious: number[] | undefined;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);

  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMinimum = current[0];
    for (let j = 1; j <= b.length; j += 1) {
      const substitution = previous[j - 1] + Number(a[i - 1] !== b[j - 1]);
      const insertion = current[j - 1] + 1;
      const deletion = previous[j] + 1;
      let value = Math.min(substitution, insertion, deletion);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        value = Math.min(value, (previousPrevious?.[j - 2] ?? limit + 1) + 1);
      }
      current.push(value);
      rowMinimum = Math.min(rowMinimum, value);
    }
    if (rowMinimum > limit) return limit + 1;
    previousPrevious = previous;
    previous = current;
  }
  return previous[b.length] <= limit ? previous[b.length] : limit + 1;
}

function typoLimit(query: string): number {
  if (query.length < 3) return 0;
  if (query.length < 7) return 1;
  return 2;
}

function queryTokens(query: string): string[] {
  return query.split(/[\s@._+-]+/).filter(Boolean);
}

function scoreRow<T extends StudentSearchable>(row: IndexedRosterRow<T>, query: string): RosterSearchMatch<T> | null {
  const fields = [row.normalizedName, row.normalizedEmail];
  if (fields.some((field) => field === query)) return { item: row.item, rank: 0, distance: 0 };
  if (fields.some((field) => field.startsWith(query))) return { item: row.item, rank: 1, distance: 0 };
  if (fields.some((field) => field.includes(query))) return { item: row.item, rank: 2, distance: 0 };

  const tokens = queryTokens(query);
  if (tokens.length > 1 && tokens.every((token) => fields.some((field) => field.includes(token)))) {
    return { item: row.item, rank: 2, distance: 0 };
  }

  const limit = typoLimit(query);
  if (limit === 0) return null;
  const candidates = fields.flatMap((field) => [field, ...queryTokens(field)]);
  const distance = Math.min(...candidates.map((candidate) => boundedDamerauLevenshtein(query, candidate, limit)));
  return distance <= limit ? { item: row.item, rank: 3, distance } : null;
}

export function searchRoster<T extends StudentSearchable>(index: RosterIndex<T>, rawQuery: string): RosterSearchMatch<T>[] {
  const query = normalizeRosterSearchText(rawQuery);
  if (!query) return index.map((row) => ({ item: row.item, rank: 2 as const, distance: 0 }));

  return index
    .map((row) => ({ row, match: scoreRow(row, query) }))
    .filter((result): result is { row: IndexedRosterRow<T>; match: RosterSearchMatch<T> } => result.match !== null)
    .sort((a, b) => (
      a.match.rank - b.match.rank
      || a.match.distance - b.match.distance
      || a.row.stableName.localeCompare(b.row.stableName)
      || a.row.position - b.row.position
    ))
    .map(({ match }) => match);
}
