import type { DataAPI } from "../api";
import type { ResolvedSignup } from "../../types";
import { mapPostgresError } from "../core/signups";
import { ROSTER_SEARCH_LIMIT, rosterSearchTerm } from "../core/walkins";
import { rosterFkRejection } from "../errors";
import { rosterIdentity } from "../core/roster";
import { signupFromRow, type SignupRow } from "./rows";
import { client } from "./helpers";
import { callRpc } from "./rpc";

type Settled = { data: unknown; error: { code?: string; message: string; details?: string | null } | null };

/** callRpc plus the GZxxx catalog, so staff see the warm copy and status. */
async function rpc<T>(call: PromiseLike<Settled>, fn: string, signupId?: string): Promise<T> {
  const res = await call;
  if (res.error) {
    const known = rosterFkRejection(res.error) ?? mapPostgresError(res.error);
    if (known) throw known;
  }
  return callRpc<T>(Promise.resolve(res), fn, signupId);
}

/** ilike pattern text: wildcards and the or() separators lose their meaning. */
const likeSafe = (q: string) => q.replace(/[%_\\,()*]/g, " ").trim();

export const walkinsDb: Pick<DataAPI, "searchRoster" | "addWalkIn"> = {
  async searchRoster(query, limit = ROSTER_SEARCH_LIMIT) {
    const term = rosterSearchTerm(query);
    const safe = term ? likeSafe(term) : "";
    if (safe.length < 3) return [];
    const p = `%${safe}%`;
    const { data, error } = await client().from("roster")
      .select("email,student_id,first_name,last_name,preferred_name,grade_level")
      .eq("active", true)
      .or(`display_name.ilike.${p},first_name.ilike.${p},last_name.ilike.${p},student_id.ilike.${p},email.ilike.${p}`)
      .order("last_name", { ascending: true }).order("first_name", { ascending: true })
      .limit(Math.min(Math.max(limit, 1), ROSTER_SEARCH_LIMIT));
    if (error) throw new Error(`roster search failed: ${error.message}`);
    return (data ?? []).map((r) => ({
      email: r.email, studentId: r.student_id,
      name: rosterIdentity({ firstName: r.first_name, lastName: r.last_name, preferredName: r.preferred_name, gradeLevel: r.grade_level }).fullName,
      gradeLevel: r.grade_level,
    }));
  },

  async addWalkIn({ opportunityId, studentEmail, actor }) {
    // One RPC (0055) locks the opportunity row, checks room, signs up and marks
    // attended, so the last seat cannot be overfilled. Walk-ins intentionally
    // bypass the shift-started check: staff choose to add them.
    const out = await rpc<{ signup: SignupRow; slot: "confirmed" | "waitlist"; position: number; created: boolean }>(
      client().rpc("add_walkin_atomic", { p_opportunity_id: opportunityId, p_email: studentEmail.trim().toLowerCase(), p_actor: actor }),
      "add_walkin_atomic");
    const signup: ResolvedSignup = { ...signupFromRow(out.signup), slot: out.slot, position: Number(out.position) };
    return { signup: { ...signup, attended: true }, created: out.created };
  },
};
