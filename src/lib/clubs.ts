// The club -> activation relation.
//
// The problem this exists for: an RPO or fundraiser from a club with no
// approved activation form on file is a guaranteed table. Today that is caught
// by a person remembering, at the meeting, after the request has already been
// read out. Three of the rows in the 2026-27 tracker are tabled for exactly
// this and nothing else.
//
// Nothing here is a new source of truth. It is a join between two records that
// already exist — the paperwork index and the club info forms — over a club
// name that is written slightly differently in each. All of the work is in
// making "STHS Model United Nations" and "Model United Nations" the same club
// without merging two clubs that are genuinely different.

import type { ClubSubmission, PaperworkItem } from "./types";

/**
 * What kind of account is asking for the money. Only a `club` needs an
 * activation form: athletic teams are cleared through the athletic department,
 * and ASB's own accounts are not clubs at all. Getting this wrong in the
 * permissive direction costs nothing; getting it wrong in the strict direction
 * means crying wolf at Mr. Pham on rows that were never at risk.
 */
export type AccountKind = "club" | "athletics" | "asb";

export type ActivationState =
  /** An approved activation is on file for this club this year. */
  | "approved"
  /** An activation was filed and the council tabled it. */
  | "tabled"
  /** No activation row at all. */
  | "missing"
  /** Not a club — the question doesn't apply. */
  | "not-required";

/** Club-name variants that mean the same club but don't normalise to the same string. */
const ALIASES: Record<string, string> = {
  "st to seoul": "santa teresa to seoul",
  "nhs": "national honors society",
  "mun": "model united nations",
  "bsu": "black student union",
  "msa": "muslim student association",
  "vsa": "vietnamese student association",
  "fsu": "filipino student union",
  "sasa": "south asian student association",
};

/** Sports whose paperwork runs through athletics, not through club activation. */
const ATHLETIC_MARKERS = [
  "football", "water polo", "cross country", "tennis", "golf", "basketball",
  "soccer", "volleyball", "wrestling", "baseball", "softball", "swim",
  "track", "badminton", "cheer", "spirit leaders", "lacrosse", "field hockey",
];

/** ASB's own accounts. They fund the school; they do not activate as clubs. */
const ASB_MARKERS = ["asb", "official gate", "student store", "activities office"];

/**
 * Canonical key for a club name. Lowercases, drops punctuation, drops the
 * "STHS" prefix everyone uses inconsistently, drops a trailing "Club", then
 * resolves known abbreviations.
 */
export function clubKey(raw: string): string {
  let k = raw.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  k = k.replace(/^(sths|santa teresa high school|the)\s+/, "").trim();
  // Only strip a trailing "club" when something is left over — "Club Rush" and
  // a hypothetical club literally named "Club" must not collapse to "".
  const stripped = k.replace(/\s+club$/, "").trim();
  if (stripped) k = stripped;
  return ALIASES[k] ?? k;
}

/** Which of the three account kinds a paperwork club name is. */
export function accountKind(raw: string): AccountKind {
  const k = clubKey(raw);
  if (ASB_MARKERS.some((m) => k === m || k.startsWith(`${m} `))) return "asb";
  if (ATHLETIC_MARKERS.some((m) => k.includes(m))) return "athletics";
  return "club";
}

/** Paperwork kinds that are a request for money and therefore need an activation behind them. */
export function isMoneyRequest(item: PaperworkItem): boolean {
  return item.kind === "rpo" || item.kind === "fundraiser";
}

/** A request nobody has ruled on yet — the only rows where a warning can still change the outcome. */
function isUndecided(item: PaperworkItem): boolean {
  return item.status === "draft" || item.status === "submitted";
}

export interface ClubStanding {
  key: string;
  /** The fullest spelling seen for this club, for display. */
  club: string;
  kind: AccountKind;
  activation: ActivationState;
  activationItem: PaperworkItem | null;
  infoForm: ClubSubmission | null;
  /** Every RPO and fundraiser this club has filed, newest meeting first. */
  requests: PaperworkItem[];
  /** Dollars asked for across those requests (fundraisers carry no amount). */
  requestedAmount: number;
  /** Undecided requests that will be tabled as things stand. */
  atRisk: PaperworkItem[];
  /** Dollars sitting in those at-risk requests. */
  atRiskAmount: number;
  /** Already-tabled requests whose club has since been activated: resubmit these. */
  readyToResubmit: PaperworkItem[];
}

export type RequestVerdict =
  | { state: "ok"; reason: null }
  | { state: "not-required"; reason: null }
  | { state: "will-table"; reason: string }
  | { state: "was-tabled"; reason: string }
  | { state: "resubmit"; reason: string };

/**
 * Builds one standing per club across both records — a club with an info form
 * and no paperwork, and a club with paperwork and no info form, are both
 * things Mr. Pham needs to see, so neither source alone is the spine.
 */
export function buildClubStandings(
  paperwork: PaperworkItem[],
  clubForms: ClubSubmission[] = [],
): ClubStanding[] {
  const byKey = new Map<string, ClubStanding>();

  function touch(name: string): ClubStanding {
    const key = clubKey(name);
    const existing = byKey.get(key);
    if (existing) {
      // Keep the fullest spelling: "STHS Model United Nations" reads better in
      // a list than "MUN", and both point at the same row.
      if (name.length > existing.club.length) existing.club = name;
      return existing;
    }
    const fresh: ClubStanding = {
      key, club: name, kind: accountKind(name), activation: "missing",
      activationItem: null, infoForm: null, requests: [], requestedAmount: 0,
      atRisk: [], atRiskAmount: 0, readyToResubmit: [],
    };
    byKey.set(key, fresh);
    return fresh;
  }

  for (const form of clubForms) touch(form.clubName).infoForm = form;

  // Transfers name two accounts ("Orchestra Club -> Tri-M"), so they are not a
  // single club's request and are deliberately left out of the join.
  for (const item of paperwork) {
    if (item.kind === "transfer") continue;
    const st = touch(item.club);
    if (item.kind === "activation") {
      // An approved activation always wins over a tabled one — a club that
      // fixed its form and came back is activated.
      if (item.status === "approved" || st.activationItem === null) {
        if (st.activationItem?.status !== "approved") st.activationItem = item;
      }
    } else if (isMoneyRequest(item)) {
      st.requests.push(item);
      st.requestedAmount += item.amount ?? 0;
    }
  }

  for (const st of byKey.values()) {
    st.activation =
      st.kind !== "club" ? "not-required"
      : st.activationItem?.status === "approved" ? "approved"
      : st.activationItem?.status === "tabled" ? "tabled"
      : st.activationItem ? "missing"
      : "missing";

    st.requests.sort((a, b) => (b.meetingDate ?? "").localeCompare(a.meetingDate ?? ""));
    const blocked = st.kind === "club" && st.activation !== "approved";
    if (blocked) {
      st.atRisk = st.requests.filter(isUndecided);
      st.atRiskAmount = st.atRisk.reduce((sum, r) => sum + (r.amount ?? 0), 0);
    } else if (st.activation === "approved") {
      st.readyToResubmit = st.requests.filter(
        (r) => r.status === "tabled" && mentionsActivation(r.tabledReason),
      );
    }
  }

  return [...byKey.values()].sort((a, b) => a.club.localeCompare(b.club));
}

/** The council writes the reason in prose; these are the two spellings in the 2026-27 minutes. */
function mentionsActivation(reason: string | null | undefined): boolean {
  if (!reason) return false;
  const r = reason.toLowerCase();
  return r.includes("activation") || r.includes("club info");
}

export function standingFor(standings: ClubStanding[], club: string): ClubStanding | undefined {
  const key = clubKey(club);
  return standings.find((s) => s.key === key);
}

/** What to say about one paperwork row, given its club's standing. */
export function requestVerdict(item: PaperworkItem, st: ClubStanding | undefined): RequestVerdict {
  if (!isMoneyRequest(item) || !st || st.kind !== "club") return { state: "not-required", reason: null };

  if (st.activation === "approved") {
    if (item.status === "tabled" && mentionsActivation(item.tabledReason)) {
      return {
        state: "resubmit",
        reason: `${st.club} is activated now — this can go back on the agenda.`,
      };
    }
    return { state: "ok", reason: null };
  }

  const why =
    st.activation === "tabled" && st.activationItem?.tabledReason
      ? `${st.club}'s activation is itself tabled: ${st.activationItem.tabledReason.toLowerCase()}.`
      : st.infoForm
        ? `${st.club} filed a club info form but has no approved activation on file.`
        : `No club activation on file for ${st.club}.`;

  if (isUndecided(item)) return { state: "will-table", reason: `Will be tabled. ${why}` };
  if (item.status === "tabled") return { state: "was-tabled", reason: why };
  return { state: "ok", reason: null };
}

/** Every undecided request that will be tabled unless an activation lands first. */
export function requestsAtRisk(standings: ClubStanding[]): { item: PaperworkItem; standing: ClubStanding }[] {
  return standings
    .flatMap((st) => st.atRisk.map((item) => ({ item, standing: st })))
    .sort((a, b) => (b.item.amount ?? 0) - (a.item.amount ?? 0));
}
