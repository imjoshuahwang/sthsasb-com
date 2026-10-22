

/** Splits an array into fixed-size slices, preserving order. Used to turn a
 *  big bulk write (e.g. the historical import's 1000+ rows) into a handful of batched
 *  upserts instead of one round trip per row. */
export function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
  return batches;
}

// PostgREST truncates collection responses at supabase/config.toml's
// max_rows (1,000 here). The imported roster already contains more than
// 1,000 historical-hours rows, so every read that promises a complete set
// must page explicitly rather than silently accepting the first response.
export const SUPABASE_PAGE_SIZE = 1000;

export type PageResult<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string; code?: string } | null;
}>;

export async function fetchAllRows<T>(
  errorPrefix: string,
  fetchPage: (from: number, to: number) => PageResult<T>,
): Promise<T[]> {
  const rows: T[] = [];
  while (true) {
    const { data, error } = await fetchPage(rows.length, rows.length + SUPABASE_PAGE_SIZE - 1);
    if (error) throw new Error(`${errorPrefix}: ${error.message}`, { cause: error });
    const page = data ?? [];
    rows.push(...page);
    if (page.length < SUPABASE_PAGE_SIZE) return rows;
  }
}
