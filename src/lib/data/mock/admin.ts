import type { DataAPI } from "../api";
import { planRosterImport, type RosterRecord } from "../core/roster";
import { allowedStudentDomain } from "../../auth";
import { id, store, log } from "./store";
import { cancellationRows, cancellationSeenKey } from "../core/cancellation-feed";

export const adminDb: Pick<DataAPI, "listAudit" | "getCancellationFeed" | "markCancellationFeedSeen" | "upsertRosterBatch"> = {
  async listAudit(limit = 100) {
    return store().audit.slice(0, limit);
  },

  async getCancellationFeed(staffEmail, now) {
    const s = store();
    const signups = s.signups.map((r) => ({ id: r.id, studentEmail: r.studentEmail, studentName: r.studentName, opportunityId: r.opportunityId }));
    const shifts = s.opportunities.map((o) => ({ id: o.id, title: o.title, startsAt: o.startsAt, capacity: o.capacity,
      confirmedCount: s.signups.filter((r) => r.opportunityId === o.id && r.state === "active" && r.slot === "confirmed").length }));
    const names = new Map([...s.roster.values()].map((r) => [r.email.toLowerCase(), `${r.firstName} ${r.lastName}`.trim()]));
    const events = s.audit.filter((e) => e.action === "signup.cancel").map((e) => ({ id: e.id, at: e.at, entityId: e.entityId }));
    return { rows: cancellationRows(events, signups, shifts, names, s.settings.get(cancellationSeenKey(staffEmail)) as string | null ?? null, now) };
  },

  async markCancellationFeedSeen(staffEmail, at) {
    const s = store();
    const key = cancellationSeenKey(staffEmail);
    const prior = s.settings.get(key);
    if (typeof prior !== "string" || at > prior) s.settings.set(key, at);
  },

  async upsertRosterBatch({ rows, dryRun, actor, fileName, diffHash }) {
    const s = store();
    const batchId = id(store(), "rb");
    // Plan and apply in one synchronous step: nothing can interleave.
    const { diff, next } = planRosterImport({
      rows, existing: s.roster.values(), dryRun, diffHash, domain: allowedStudentDomain(), batchId,
    });
    if (next) {
      s.roster = new Map(next.map((r: RosterRecord) => [r.email, r]));
      const counts = {
        new: diff.new.length, changed: diff.changed.length,
        unchanged: diff.unchanged, deactivated: diff.deactivated.length,
      };
      s.rosterImports.push({ id: batchId, actor, fileName, counts });
      log(s, actor, "roster.import", "roster", batchId,
        `Imported ${fileName || "roster file"}: ${counts.new} new, ${counts.changed} changed, ${counts.unchanged} unchanged, ${counts.deactivated} deactivated`);
    }
    return diff;
  },
};
