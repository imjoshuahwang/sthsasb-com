// Bulk hours adjustments and their undo, shared by the mock backend and the
// adjust_hours_bulk / undo_hours_batch RPCs (migration 0033). Pure: no I/O.

import { DataRejection } from "../errors";
import { gzRejection } from "./signups";

export interface HoursBatch {
  id: string;
  entryCount: number;
  undoneAt: string | null;
}

export type BulkAdjustPlan =
  | { kind: "replay"; entryCount: number }
  | { kind: "insert"; emails: string[] };

/** Same batch id twice is a replay (retries are safe); otherwise the distinct,
 *  lowercased emails to insert. Empty list is refused (22023), any email off
 *  the roster refuses the whole batch (GZ009) naming who. */
export function planBulkAdjust(input: {
  batchId: string; emails: string[]; onRoster: (email: string) => boolean; batches: Map<string, HoursBatch>;
}): BulkAdjustPlan {
  const emails = [...new Set(input.emails.map((e) => e.trim().toLowerCase()).filter(Boolean))];
  if (emails.length === 0) throw new DataRejection(400, "Select at least one student.");
  const existing = input.batches.get(input.batchId);
  if (existing) return { kind: "replay", entryCount: existing.entryCount };
  const missing = emails.filter((e) => !input.onRoster(e));
  if (missing.length > 0) throw new DataRejection(403, `Some students are not on the roster: ${missing.join(", ")}.`);
  return { kind: "insert", emails };
}

/** Unknown batch is 404; a second undo is GZ007. */
export function assertBatchUndoable(batch: HoursBatch | undefined): HoursBatch {
  if (!batch) throw new DataRejection(404, "That batch does not exist.");
  if (batch.undoneAt) throw gzRejection("GZ007");
  return batch;
}

/** Maps the RPC's GZ009 (detail = csv emails) to the message the mock throws. */
export function rosterRejection(detail: string | null | undefined): DataRejection {
  const list = (detail ?? "").split(",").map((e) => e.trim()).filter(Boolean);
  return new DataRejection(403, list.length ? `Some students are not on the roster: ${list.join(", ")}.` : "Some students are not on the roster.");
}
