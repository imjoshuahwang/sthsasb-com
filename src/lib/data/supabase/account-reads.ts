import { type SupabaseClient } from "@supabase/supabase-js";
import { type AccountStatus } from "../../types";
import { fetchAllRows } from "./paging";

export async function loadAccountStatusRows(
  sb: SupabaseClient,
): Promise<{ email: string; status?: AccountStatus | null }[]> {
  return fetchAllRows<{ email: string; status: AccountStatus | null }>(
    "accounts list failed",
    (from, to) => sb.from("accounts").select("email, status").order("email", { ascending: true }).range(from, to),
  );
}
