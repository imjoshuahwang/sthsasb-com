// Pure derivations shared by both backends. Neither mock.ts nor supabase.ts
// gets to have its own opinion about who ranks where or what needs triaging —
// they fetch rows, these functions decide.

import {
  GRADE_LABELS, GRADE_LEVELS,
  type ClassStanding, type ClubSubmission, type GradeLevel, type HoursRequest, type Leaderboard,
  type Opportunity, type ResolvedSignup, type StaffBoard, type StudentSummary,
  type TriageCard,
} from "../types";
import { roundHours } from "../my-hours";
import { encodeCardId } from "./core";
import { displayName, isAdminEmail, isStaffEmail, isStudentEmail } from "../students";

const round1 = (n: number) => Math.round(n * 10) / 10;

/**
 * The district export (and the Gatsby scheduling import) can carry rows dated
 * months into the future — a shift that's on the calendar isn't one that
 * happened. Shared here so mock and Supabase can't drift on the cutoff: a
 * student is ranked, and credited toward any goal, on work already done —
 * never on a date that hasn't arrived yet.
 */
export function isEarned(createdAt: string, now: number): boolean {
  return new Date(createdAt).getTime() <= now;
}

/** Filters an hours list down to rows that have actually happened. */
export function earnedEntries<T extends { createdAt: string }>(entries: T[], now: number): T[] {
  return entries.filter((h) => isEarned(h.createdAt, now));
}

/** Shared by both sides of the board so a teacher and a student with the same
 *  hours are ranked, rounded, and rendered by exactly the same rules. */
function rank(people: StudentSummary[]) {
  const earners = people.filter((s) => s.totalHours > 0);
  const ranked = [...earners].sort(
    (a, b) => b.totalHours - a.totalHours || a.name.localeCompare(b.name),
  );
  const entry = (s: StudentSummary) => ({
    displayName: displayName(s.name),
    hours: roundHours(s.totalHours),
  });
  return {
    earners,
    topEarner: ranked[0] ? entry(ranked[0]) : null,
    top: ranked.slice(0, 5).map(entry),
    average: round1(
      earners.length ? earners.reduce((t, s) => t + s.totalHours, 0) / earners.length : 0,
    ),
  };
}

/**
 * Two sides, one board. Students and staff are split by email domain before
 * anything is ranked, so a teacher who was hand-granted hours can never top
 * the student board or move a class average — and, because staff hold the bulk
 * of the logged hours, students are never buried underneath them either.
 */
export function buildLeaderboard(people: StudentSummary[]): Leaderboard {
  // Admins operate the board but never participate in its student/staff
  // population, totals, or rankings. Do this before every downstream split
  // so an admin address on either district domain cannot leak into a count.
  const countedPeople = people.filter((p) => !isAdminEmail(p.email));
  const students = countedPeople.filter((p) => isStudentEmail(p.email));
  const excludedNonStudents = countedPeople.length - students.length;
  const staffRank = rank(countedPeople.filter((p) => isStaffEmail(p.email)));
  const staff: StaffBoard = {
    topEarner: staffRank.topEarner,
    averageHours: staffRank.average,
    top: staffRank.top,
    earnerCount: staffRank.earners.length,
  };
  const { earners, topEarner, top, average: avg } = rank(students);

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

  return {
    topEarner,
    classAverage: avg,
    top,
    classStandings,
    topClass: classStandings[0] ?? null,
    ungraded: [...earners]
      .filter((s) => s.gradeLevel === null)
      .sort((a, b) => b.totalHours - a.totalHours)
      .map((s) => ({ displayName: displayName(s.name), hours: roundHours(s.totalHours) })),
    excludedNonStudents,
    // Reported so the page can qualify the standings rather than present a
    // four-class race decided by whatever fraction of the roster has a grade.
    gradedStudents: students.filter((s) => s.gradeLevel !== null).length,
    studentCount: students.length,
    earnerHours: [...earners].map((s) => s.totalHours).sort((a, b) => b - a),
    staff,
  };
}

/** Do the class standings represent the school, or a handful of accounts?
 *  Under half the roster graded and the standings are a sample, not a result. */
export function standingsAreRepresentative(l: Leaderboard): boolean {
  return l.studentCount > 0 && l.gradedStudents * 2 >= l.studentCount;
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

/** Pending hours requests as triage cards, oldest first. Like attendance they
 *  award hours, so callers prepend them to the deck. */
export function buildHoursRequestCards(requests: HoursRequest[]): TriageCard[] {
  return requests
    .filter((r) => r.status === "pending")
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((r) => ({
      id: encodeCardId({ kind: "hours_request", id: r.id }),
      kind: "hours_request" as const,
      question: `${r.studentName} requests +${r.hours}h — ${r.justification}`,
      context: r.voucherNote ? `Voucher: ${r.voucherNote}` : "No voucher note provided.",
      meta: `+${r.hours}h`,
      yesLabel: "Approve",
      noLabel: "Deny",
      studentName: r.studentName,
      hours: r.hours,
    }));
}
