import { type SupabaseClient } from "@supabase/supabase-js";

export async function logAudit(
  sb: SupabaseClient, actor: string, action: string, entity: string, entityId: string, detail: string,
): Promise<void> {
  const { error } = await sb.from("audit_log").insert({ actor, action, entity, entity_id: entityId, detail });
  if (error) throw new Error(`audit_log insert failed: ${error.message}`);
}

/** The name on file for an email, never a caller-supplied one: the roster
 *  directory (students) first, then the account, then the email itself. */
export async function resolveStudentName(sb: SupabaseClient, email: string): Promise<string> {
  const key = email.trim().toLowerCase();
  const roster = await sb.from("students").select("name").eq("email", key).maybeSingle();
  if (roster.error) throw new Error(`students name lookup failed: ${roster.error.message}`);
  const rosterName = (roster.data as { name?: string } | null)?.name?.trim();
  if (rosterName) return rosterName;
  const account = await sb.from("accounts").select("name").eq("email", key).maybeSingle();
  if (account.error) throw new Error(`accounts name lookup failed: ${account.error.message}`);
  return (account.data as { name?: string } | null)?.name?.trim() || key;
}

/** Directory sync run right after the primary write. students.email
 *  references roster (migration 0030), so a staff or otherwise non-roster
 *  email has no directory row: that is skipped explicitly, not an error. Any
 *  real failure is surfaced. */
export async function touchStudent(sb: SupabaseClient, email: string, name: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const { data, error: readError } = await sb.from("roster").select("email").eq("email", normalized).maybeSingle();
  if (readError) throw new Error(`roster select failed: ${readError.message}`);
  if (!data) return;
  const { error } = await sb.from("students").upsert({ email: normalized, name }, { onConflict: "email" });
  if (error) throw new Error(`students upsert failed: ${error.message}`);
}
