import type { TriageCard, TriageHistoryEntry } from "../../types";
import type { DataAPI } from "../index";
import { schoolDateOf } from "../../opportunities";
import { buildTriageCards } from "../derive";
import { hoursDb } from "./hours";
import { signupsDb } from "./signups";
import { id, store, log } from "./store";
import { recordTriageHistory, revertOneTriageEntry, resolve } from "./helpers";

export const triageDb: Pick<DataAPI, "listTriageCards" | "resolveTriageCard" | "listTriageHistory" | "undoTriageDecision" | "undoTriageFrom"> = {
  async listTriageCards(): Promise<TriageCard[]> {
    const s = store();
    const signupsByOpportunity = new Map(
      s.opportunities.map((o) => [o.id, resolve(s, o.id)] as const),
    );
    const { classStandings } = await hoursDb.leaderboard();
    const cards = buildTriageCards({
      now: Date.now(),
      opportunities: s.opportunities,
      signupsByOpportunity,
      clubs: s.clubs,
      decidedCardIds: new Set(s.triageDecisions.keys()),
      standings: classStandings,
    });
    // Hours requests aren't part of derive.ts's buildTriageCards (that stays
    // opportunity/club shaped) — built here and prepended, since like
    // attendance they directly award hours and should be cleared first.
    const pendingRequests = s.hoursRequests
      .filter((r) => r.status === "pending")
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const requestCards: TriageCard[] = pendingRequests.map((r) => ({
      id: `hoursreq:${r.id}`,
      kind: "hours_request",
      question: `${r.studentName} requests +${r.hours}h — ${r.justification}`,
      context: r.voucherNote ? `Voucher: ${r.voucherNote}` : "No voucher note provided.",
      meta: `+${r.hours}h`,
      yesLabel: "Approve",
      noLabel: "Deny",
    }));
    const now = Date.now();
    return [...requestCards, ...cards].filter((c) => {
      const until = s.triageSnoozedUntil.get(c.id);
      return !until || new Date(until).getTime() <= now;
    });
  },

  async resolveTriageCard({ cardId, decision, actor, sessionId }) {
    const s = store();
    // A caller that never opens a "deck" (Gatsby's own actions, tests) gets a
    // singleton session — undo-the-deck on a lone decision just undoes that
    // one decision, which is the correct behavior for a session of one.
    const session = sessionId ?? id(s, "sess");

    // Generic across every card kind — snoozes the card without touching
    // whatever it's asking about, so it just resurfaces later re-derived
    // from live state (same deterministic id) instead of being decided.
    if (decision === "remind_later") {
      const until = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      s.triageSnoozedUntil.set(cardId, until);
      log(s, actor, "triage.snooze", "triage_card", cardId, `Snoozed until ${until}`);
      const historyId = recordTriageHistory(
        s, session, cardId, decision, "Reminding you tomorrow", actor, { kind: "snooze", cardId },
      );
      return { ok: true, message: "Reminding you tomorrow", historyId };
    }
    // A fresh decision on a card that was previously snoozed should clear
    // the snooze — otherwise a stale entry lingers in the map forever
    // (harmless, since listTriageCards only reads it for still-live ids, but
    // needless growth for a card that's now actually resolved).
    s.triageSnoozedUntil.delete(cardId);
    const yes = decision === "yes";

    if (cardId.startsWith("hoursreq:")) {
      const requestId = cardId.slice("hoursreq:".length);
      const req = s.hoursRequests.find((r) => r.id === requestId);
      if (!req || req.status !== "pending") return { ok: false, message: "That request is gone." };
      const { awardedHoursEntryId } = await hoursDb.resolveHoursRequest({
        requestId, decision: yes ? "approved" : "denied", actor,
      });
      const message = yes
        ? `+${req.hours}h approved for ${req.studentName}` : `Denied request from ${req.studentName}`;
      const historyId = recordTriageHistory(
        s, session, cardId, decision, message, actor, { kind: "hours_request", requestId, awardedHoursEntryId },
      );
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("att:")) {
      const signupId = cardId.slice(4);
      const su = s.signups.find((x) => x.id === signupId);
      if (!su) return { ok: false, message: "That signup is gone." };
      await signupsDb.setAttendance({ signupId, attended: yes, actor });
      const message = `${su.studentName} ${yes ? "marked present" : "marked absent"}`;
      const historyId = recordTriageHistory(s, session, cardId, decision, message, actor, { kind: "attendance", signupId });
      return { ok: true, message, historyId };
    }

    if (cardId.startsWith("staff:")) {
      const oppId = cardId.slice(6);
      const o = s.opportunities.find((x) => x.id === oppId);
      if (!o) return { ok: false, message: "That event is gone." };
      s.triageDecisions.set(cardId, decision);
      log(s, actor, yes ? "triage.delegate" : "triage.dismiss", "opportunity", oppId,
        yes ? `Delegated "${o.title}" for staffing` : `Left "${o.title}" unstaffed`);
      const message = yes ? `${o.title} delegated` : `${o.title} left as is`;
      const historyId = recordTriageHistory(s, session, cardId, decision, message, actor, { kind: "staffing", cardId });
      return { ok: true, message, historyId };
    }

    if (cardId === "clubs:pending") {
      const pending = s.clubs.filter((c) => c.reviewStatus === "pending");
      if (pending.length === 0) return { ok: false, message: "Nothing pending." };
      const at = new Date().toISOString();
      const clubIds = pending.map((c) => c.id);
      for (const c of pending) {
        c.reviewStatus = yes ? "approved" : "deferred";
        c.reviewedBy = actor;
        c.reviewedAt = at;
      }
      log(s, actor, yes ? "club.approve" : "club.defer", "club", "batch",
        `${pending.length} club ${pending.length === 1 ? "file" : "files"} ${yes ? "approved" : "deferred"}`);
      const message = `${pending.length} ${yes ? "approved" : "deferred"}`;
      const historyId = recordTriageHistory(s, session, cardId, decision, message, actor, { kind: "clubs_batch", clubIds });
      return { ok: true, message, historyId };
    }

    return { ok: false, message: "Unknown card." };
  },

  async listTriageHistory() {
    const s = store();
    const today = schoolDateOf(new Date());
    return s.triageHistory
      .filter((e) => schoolDateOf(e.at) === today)
      // Newest first, but a rewound-then-redone clock (rare, mock only) can't
      // invert this — insertion order (unshift) is the tiebreak, not `at`.
      .map((e): TriageHistoryEntry => ({
        id: e.id, sessionId: e.sessionId, cardId: e.cardId, kind: e.kind, decision: e.decision,
        summary: e.summary, actor: e.actor, at: e.at, revertedAt: e.revertedAt, revertedBy: e.revertedBy,
      }));
  },

  async undoTriageDecision({ historyId, actor }) {
    const s = store();
    const entry = s.triageHistory.find((e) => e.id === historyId);
    if (!entry) return { ok: false, message: "That decision is gone." };
    return revertOneTriageEntry(s, entry, actor);
  },

  async undoTriageFrom({ historyId, actor }) {
    const s = store();
    const anchor = s.triageHistory.find((e) => e.id === historyId);
    if (!anchor) return { ok: false, message: "That decision is gone.", revertedCount: 0 };
    // triageHistory is newest-first, so "this entry and everything after it
    // in time" is everything from the anchor's index to the end of the array.
    const anchorIndex = s.triageHistory.indexOf(anchor);
    const targets = s.triageHistory.slice(anchorIndex).filter((e) => !e.revertedAt);
    let revertedCount = 0;
    const skipped: string[] = [];
    for (const entry of targets) {
      const result = await revertOneTriageEntry(s, entry, actor);
      if (result.ok) revertedCount += 1;
      else skipped.push(entry.summary);
    }
    if (revertedCount === 0) {
      return { ok: false, message: skipped.length ? `Couldn't undo any of it — ${skipped[0]}` : "Nothing to undo.", revertedCount };
    }
    const message = skipped.length
      ? `Undid ${revertedCount}, skipped ${skipped.length} that changed since (${skipped[0]})`
      : `Undid ${revertedCount} decision${revertedCount === 1 ? "" : "s"}`;
    return { ok: true, message, revertedCount };
  },
};
