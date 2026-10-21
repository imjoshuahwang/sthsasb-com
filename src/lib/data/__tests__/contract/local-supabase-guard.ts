// Safety rail for the opt-in DB contract run: the service-role key is only
// ever used against a loopback Supabase, so prod can never be hit.
export function assertLocalSupabaseUrl(raw: string | undefined): string {
  let host = "";
  try { host = new URL(raw ?? "").hostname; } catch { /* fall through */ }
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`contract DB run refuses non-local Supabase URL: ${raw ?? "(unset)"}`);
  }
  return raw as string;
}
