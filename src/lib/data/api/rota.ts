import type { LtaRotaEntry, LtaSlot } from "../core/lta-rota";

export interface LtaSkipDate {
  /** "YYYY-MM-DD", a weekday. */
  day: string;
  reason: string | null;
  markedBy: string;
  markedAt: string;
}

export interface RotaAPI {
  /** Rota entries with fromWeek <= weekStart <= toWeek (Mondays, inclusive), oldest first. */
  listLtaRota(fromWeek: string, toWeek: string): Promise<LtaRotaEntry[]>;
  /** Marked skip dates with from <= day <= to, oldest first. */
  listLtaSkipDates(from: string, to: string): Promise<LtaSkipDate[]>;
  /** Dated slots generated from the rota for those weeks, skipping marked dates. */
  listLtaSlots(fromWeek: string, toWeek: string): Promise<LtaSlot[]>;
  /** Table runs that week (replaces any other); tableId null clears the week. */
  setRotaTable(input: { weekKey: string; tableId: string | null; actor: string }): Promise<void>;
  /** skip=true marks (reason updated if re-marked), false unmarks. */
  setLtaSkipDate(input: { day: string; skip: boolean; reason?: string | null; actor: string }): Promise<void>;
  /** Atomically exchanges the two tables on every rota week >= fromWeek (default: all). 400 if same table. */
  swapRotaTables(input: { tableA: string; tableB: string; fromWeek?: string; actor: string }): Promise<void>;
  /** The member's table's next LTA slot on or after `today` (default Pacific today), or null. */
  getNextLtaForMember(email: string, today?: string): Promise<LtaSlot | null>;
}
