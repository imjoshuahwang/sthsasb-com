import type { DataAPI } from "../api";
import { DataRejection, writeError } from "../errors";
import { SLIP_NOT_ROSTERED_MESSAGE, assertSlipForSignup, currentSlipYear, slipOnFile } from "../core";
import { client, logAudit } from "./helpers";

const norm = (email: string) => email.trim().toLowerCase();

async function schoolYear(): Promise<string> {
  const { data, error } = await client().from("app_settings").select("value").eq("key", "school_year").maybeSingle();
  if (error) throw new Error(`app_settings read failed: ${error.message}`);
  return currentSlipYear(data?.value);
}

async function getSlipStatus(email: string): Promise<boolean> {
  const { data, error } = await client().from("roster").select("slip_school_year").eq("email", norm(email)).maybeSingle();
  if (error) throw new Error(`roster select failed: ${error.message}`);
  return slipOnFile(data?.slip_school_year, await schoolYear());
}

/** Signup guard (mirrors the 0043 trigger, which is the real enforcement):
 *  one cheap read of the event flag, and the roster/settings reads only when it is set. */
export async function assertSlipGate(eventId: string, email: string): Promise<void> {
  const { data: ev, error } = await client().from("opportunity_events").select("requires_slip").eq("id", eventId).maybeSingle();
  if (error) throw new Error(`opportunity_events select failed: ${error.message}`);
  if (!ev?.requires_slip) return;
  assertSlipForSignup(true, await getSlipStatus(email));
}

export const slipsDb: Pick<DataAPI, "getSlipStatus" | "listSlipEmails" | "setSlip" | "setSlipMany"> = {
  getSlipStatus,
  async listSlipEmails() {
    const year = await schoolYear();
    const { data, error } = await client().from("roster").select("email").eq("slip_school_year", year).limit(5000);
    if (error) throw new Error(`roster select failed: ${error.message}`);
    return (data ?? []).map((r) => r.email).sort();
  },
  async setSlip({ email, onFile, actor }) {
    const sb = client();
    const year = onFile ? await schoolYear() : null;
    const { data, error } = await sb.from("roster").update({ slip_school_year: year }).eq("email", norm(email)).select("email");
    if (error) throw writeError("roster slip update", error);
    if (!data || data.length === 0) throw new DataRejection(422, SLIP_NOT_ROSTERED_MESSAGE);
    await logAudit(sb, actor, "student.slip", "student", norm(email), `Permission slip ${onFile ? "received" : "cleared"}`);
  },
  async setSlipMany({ emails, onFile, actor }) {
    const sb = client();
    const list = [...new Set(emails.map(norm))];
    if (list.length === 0) return { updated: 0 };
    const year = onFile ? await schoolYear() : null;
    const { data, error } = await sb.from("roster").update({ slip_school_year: year }).in("email", list).select("email");
    if (error) throw writeError("roster slip update", error);
    const updated = data?.length ?? 0;
    if (updated > 0) await logAudit(sb, actor, "student.slip", "student", `${updated} students`, `Permission slip ${onFile ? "received" : "cleared"} for ${updated}`);
    return { updated };
  },
};
