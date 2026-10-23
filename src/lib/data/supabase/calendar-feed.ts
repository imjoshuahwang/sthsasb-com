import type { CalendarFeedAPI } from "../api/calendar-feed";
import { resetCodeNoStudent } from "../errors";
import { client } from "./helpers";

const toBytea = (b: Uint8Array) => `\\x${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;

export const calendarFeedDb: CalendarFeedAPI = {
  async issueCalendarToken({ email, tokenHash, actor }) {
    const { data, error } = await client().rpc("issue_calendar_token", {
      p_email: email.trim().toLowerCase(), p_token_hash: toBytea(tokenHash), p_actor: actor,
    });
    if (error) {
      if (error.code === "GZ009") throw resetCodeNoStudent();
      throw new Error(`calendar token issue failed: ${error.message}`);
    }
    return { createdAt: new Date(data as string).toISOString() };
  },
  async findCalendarTokenOwner(tokenHash) {
    const { data, error } = await client().from("calendar_tokens").select("email")
      .eq("token_hash", toBytea(tokenHash)).is("revoked_at", null).maybeSingle();
    if (error) throw new Error(`calendar_tokens read failed: ${error.message}`);
    if (!data) return null;
    // A deactivated student's link stops working, same as an unknown one.
    const roster = await client().from("roster").select("active").eq("email", data.email).maybeSingle();
    if (roster.error) throw new Error(`roster read failed: ${roster.error.message}`);
    return roster.data?.active ? data.email : null;
  },
  async getCalendarTokenInfo(email) {
    const { data, error } = await client().from("calendar_tokens").select("created_at")
      .eq("email", email.trim().toLowerCase()).is("revoked_at", null).maybeSingle();
    if (error) throw new Error(`calendar_tokens read failed: ${error.message}`);
    return data ? { createdAt: new Date(data.created_at).toISOString() } : null;
  },
};
