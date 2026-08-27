// Pure derivations shared by both backends. Neither mock.ts nor supabase.ts
// gets to have its own opinion about who ranks where or what needs triaging —
// they fetch rows, these functions decide.

import {
  GRADE_LABELS, GRADE_LEVELS,
  type ClassStanding, type ClubSubmission, type GradeLevel, type Leaderboard,
  type Opportunity, type ResolvedSignup, type StudentSummary, type TriageCard,
} from "../types";
import { displayName, isStudentEmail } from "../students";

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * Students only. Staff and admin accounts are dropped by email domain before
 * anything is ranked, so a teacher who was hand-granted hours can never top
 * the board or move a class average.
 */
export function buildLeaderboard(people: StudentSummary[]): Leaderboard {
  const students = people.filter((p) => isStudentEmail(p.email));
  const excludedNonStudents = people.length - students.length;
  const earners = students.filter((s) => s.totalHours > 0);
  const ranked = [...earners].sort(
    (a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name),
  );

  // A grade stands as soon as it has any student on record, not just earners:
  // a class of 20 with two contributors should not out-average a class of
  // three who all showed up, and "Freshmen — 0h" is real information in a
  // class competition rather than a row worth hiding.
  const classStandings: ClassStanding[] = GRADE_LEVELS.map((grade: GradeLevel) => {
    const inGrade = students.filter((s) => s.gradeLevel === grade);
    const totalHours = round1(inGrade.reduce((t, s) => t + s.totalHours, 0));
    return {
      grade,
      label: GRADE_LABELS[grade],
      studentCount: inGrade.length,
      totalHours,
      averageHours: inGrade.length ? round1(totalHours / inGrade.length) : 0,
    };
  })
    .filter((c) => c.studentCount > 0)
    .sort((a, b) => b.averageHours - a.averageHours || b.totalHours - a.totalHours);

  const avg = earners.length
    ? earners.reduce((t, s) => t + s.totalHours, 0) / earners.length
    : 0;

  return {
    topEarner: ranked[0]
      ? { displayName: displayName(ranked[0].name), hours: ranked[0].totalHours }
      : null,
    classAverage: round1(avg),
    top: ranked.slice(0, 5).map((s) => ({ displayName: displayName(s.name), hours: s.totalHours })),
    classStandings,
    topClass: classStandings[0] ?? null,
    ungraded: earners
      .filter((s) => s.gradeLevel === null)
      .sort((a, b) => b.totalHours - a.totalHours)
      .map((s) => ({ displayName: displayName(s.name), hours: s.totalHours })),
    excludedNonStudents,
  };
}

/** The class carrying the least — who a loose job should be handed to. */
export function delegationTarget(standings: ClassStanding[]): string {
  if (standings.length === 0) return GRADE_LABELS[11];
  return standings[standings.length - 1].label;
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", {
  weekday: "short", month: "short", day: "numeric", timeZone: "America/Los_Angeles",
});
const SHORT_TIME = new Intl.DateTimeFormat("en-US", {
  hour: "numeric", minute: "2-digit", timeZone: "America/Los_Angeles",
});

function when(o: Opportunity): string {
  const start = new Date(o.startsAt);
  return `${SHORT_DATE.format(start)} · ${SHORT_TIME.format(start)} · ${o.location}`;
}

export const STAFFING_HORIZON_DAYS = 14;

export interface TriageInputs {
  now: number;
  opportunities: Opportunity[];
  /** Active signups keyed by opportunity id, already slot-resolved. */
  signupsByOpportunity: Map<string, ResolvedSignup[]>;
  clubs: ClubSubmission[];
  /** Card ids already decided — staffing cards are the only ones needing this. */
  decidedCardIds: Set<string>;
  standings: ClassStanding[];
}

/**
 * Builds the deck. Order is deliberate: attendance first (it is the only thing
 * that awards hours, so it blocks students), then unstaffed events, then the
 * club review batch.
 */
export function buildTriageCards(input: TriageInputs): TriageCard[] {
  const { now, opportunities, signupsByOpportunity, clubs, decidedCardIds, standings } = input;
  const cards: TriageCard[] = [];

  const ended = opportunities
    .filter((o) => new Date(o.endsAt).getTime() < now && o.status !== "draft")
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt));

  for (const o of ended) {
    const roster = signupsByOpportunity.get(o.id) ?? [];
    for (const s of roster) {
      if (s.state !== "active" || s.attended !== null || s.slot !== "confirmed") continue;
      cards.push({
        id: `att:${s.id}`,
        kind: "attendance",
        question: `Was ${s.studentName} present at ${o.title}?`,
        context: when(o),
        meta: o.hoursValue > 0 ? `+${o.hoursValue}h` : null,
        yesLabel: "Present",
        noLabel: "No-show",
      });
    }
  }

  const horizon = now + STAFFING_HORIZON_DAYS * 86_400_000;
  const target = delegationTarget(standings);
  for (const o of opportunities) {
    if (o.status !== "open") continue;
    const startsAt = new Date(o.startsAt).getTime();
    if (startsAt < now || startsAt > horizon) continue;
    const confirmed = (signupsByOpportunity.get(o.id) ?? []).filter(
      (s) => s.state === "active" && s.slot === "confirmed",
    ).length;
    if (confirmed > 0) continue;
    const id = `staff:${o.id}`;
    if (decidedCardIds.has(id)) continue;
    cards.push({
      id,
      kind: "staffing",
      question: `Confirm ${o.title} is unassigned — delegate to ${target}?`,
      context: when(o),
      meta: `${o.capacity} spots`,
      yesLabel: `Delegate to ${target}`,
      noLabel: "Leave it",
    });
  }

  const pendingClubs = clubs.filter((c) => c.reviewStatus === "pending");
  if (pendingClubs.length > 0) {
    cards.push({
      id: "clubs:pending",
      kind: "club_review",
      question: `${pendingClubs.length} pending club activation ${
        pendingClubs.length === 1 ? "file needs" : "files need"
      } review — approve?`,
      context: pendingClubs.slice(0, 4).map((c) => c.clubName).join(", ") +
        (pendingClubs.length > 4 ? `, +${pendingClubs.length - 4} more` : ""),
      meta: null,
      yesLabel: "Approve all",
      noLabel: "Defer",
    });
  }

  return cards;
}
