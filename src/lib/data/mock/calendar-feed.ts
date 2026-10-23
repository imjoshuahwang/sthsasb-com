import type { CalendarFeedAPI } from "../api/calendar-feed";
import { resetCodeNoStudent } from "../errors";
import { log, store } from "./store";

const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");

export const calendarFeedDb: CalendarFeedAPI = {
  async issueCalendarToken({ email, tokenHash, actor }) {
    const s = store();
    const normalized = email.trim().toLowerCase();
    if (s.accounts.get(normalized)?.role !== "student") throw resetCodeNoStudent();
    const now = Date.now();
    for (const t of s.calendarTokens) if (t.email === normalized && t.revokedAt === undefined) t.revokedAt = now;
    s.calendarTokens.push({ email: normalized, tokenHash: hex(tokenHash), createdAt: now });
    log(s, actor.trim().toLowerCase(), "account.calendar_token_issued", "account", normalized, "Calendar feed link issued");
    return { createdAt: new Date(now).toISOString() };
  },
  async findCalendarTokenOwner(tokenHash) {
    const h = hex(tokenHash);
    return store().calendarTokens.find((t) => t.tokenHash === h && t.revokedAt === undefined)?.email ?? null;
  },
  async getCalendarTokenInfo(email) {
    const row = store().calendarTokens.find((t) => t.email === email.trim().toLowerCase() && t.revokedAt === undefined);
    return row ? { createdAt: new Date(row.createdAt).toISOString() } : null;
  },
};
