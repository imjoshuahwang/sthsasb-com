import { type SupabaseClient } from "@supabase/supabase-js";

export async function logAudit(
  sb: SupabaseClient, actor: string, action: string, entity: string, entityId: string, detail: string,
): Promise<void> {
  const { error } = await sb.from("audit_log").insert({ actor, action, entity, entity_id: entityId, detail });
  if (error) throw new Error(`audit_log insert failed: ${error.message}`);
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
