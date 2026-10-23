import type { DataAPI } from "../api";
import { DataRejection } from "../errors";
import { SLIP_NOT_ROSTERED_MESSAGE, currentSlipYear, slipOnFile } from "../core";
import { log, store, type Store } from "./store";

const norm = (email: string) => email.trim().toLowerCase();
const yearOf = (s: Store) => currentSlipYear(s.settings.get("school_year"));

/** Whether this email has a slip on file now (false for an unknown email). */
export function slipOnFileFor(s: Store, email: string): boolean {
  return slipOnFile(s.roster.get(norm(email))?.slipSchoolYear, yearOf(s));
}

export const slipsDb: Pick<DataAPI, "getSlipStatus" | "listSlipEmails" | "setSlip" | "setSlipMany"> = {
  async getSlipStatus(email) {
    return slipOnFileFor(store(), email);
  },
  async listSlipEmails() {
    const s = store();
    return [...s.roster.keys()].filter((e) => slipOnFileFor(s, e)).sort();
  },
  async setSlip({ email, onFile, actor }) {
    const s = store();
    const rec = s.roster.get(norm(email));
    if (!rec) throw new DataRejection(422, SLIP_NOT_ROSTERED_MESSAGE);
    rec.slipSchoolYear = onFile ? yearOf(s) : null;
    log(s, actor, "student.slip", "student", rec.email, `Permission slip ${onFile ? "received" : "cleared"}`);
  },
  async setSlipMany({ emails, onFile, actor }) {
    const s = store();
    const hit = [...new Set(emails.map(norm))].filter((e) => s.roster.has(e));
    for (const e of hit) s.roster.get(e)!.slipSchoolYear = onFile ? yearOf(s) : null;
    if (hit.length > 0) log(s, actor, "student.slip", "student", `${hit.length} students`, `Permission slip ${onFile ? "received" : "cleared"} for ${hit.length}`);
    return { updated: hit.length };
  },
};
