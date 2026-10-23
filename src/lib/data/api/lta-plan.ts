import type { LtaPlan, LtaPlanEntry } from "../core/lta-plan";

export interface LtaPlanAPI {
  setLtaPlan(input: { tableId: string; weekStart: string; actorEmail: string; plan: Partial<LtaPlan>; today?: string }): Promise<LtaPlanEntry>;
  setLtaRecap(input: { tableId: string; weekStart: string; actorEmail: string; recap: string[]; today?: string }): Promise<LtaPlanEntry>;
  /** Staff view: scheduled slots dated within the range. */
  listLtaPlans(input: { from: string; to: string; today?: string }): Promise<LtaPlanEntry[]>;
  /** The member's own scheduled slot in this week. */
  getLtaPlan(email: string, weekStart: string, today?: string): Promise<LtaPlanEntry | null>;
}
