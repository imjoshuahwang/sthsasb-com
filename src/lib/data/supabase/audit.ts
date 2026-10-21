import { type SupabaseClient } from "@supabase/supabase-js";

export async function logAudit(
  sb: SupabaseClient, actor: string, action: string, entity: string, entityId: string, detail: string,
): Promise<void> {
  const { error } = await sb.from("audit_log").insert({ actor, action, entity, entity_id: entityId, detail });
  if (error) throw new Error(`audit_log insert failed: ${error.message}`);
}

/** Directory sync run right after the primary write. A failed upsert is
 *  surfaced (not swallowed) so a missing roster row is never silent. */
export async function touchStudent(sb: SupabaseClient, email: string, name: string): Promise<void> {
  const { error } = await sb.from("students").upsert({ email: email.trim().toLowerCase(), name }, { onConflict: "email" });
  if (error) throw new Error(`students upsert failed: ${error.message}`);
}
