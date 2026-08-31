// runFullExport(): mirrors the entire dataset into Mr. Pham's Google Sheet.
// This is a ONE-WAY, OVERWRITE mirror: whatever's in the Sheet after a run
// is a full snapshot of `db` at that moment. Anything Mr. Pham types
// directly into the Sheet is never read back into the app — see
// docs/sheet-export.md. He gets it because Sheets is what he trusts, not
// because it's a second source of truth.

import { db } from "@/lib/data";
import { isAdminEmail } from "@/lib/students";
import type {
  AuditEvent, ClubSubmission, HoursEntry, Leaderboard, OpportunityWithCounts, ResolvedSignup,
} from "@/lib/types";
import { ensureTabs, overwriteTab } from "./google";

const TABS = ["Opportunities", "Signups", "Hours", "Clubs", "AuditLog", "Summary"] as const;
type TabName = (typeof TABS)[number];

export interface TabResult {
  tab: TabName;
  ok: boolean;
  rows: number; // data rows written, header excluded
  error?: string;
}

export interface ExportResult {
  ok: boolean; // true only if every tab wrote successfully
  startedAt: string;
  finishedAt: string;
  tabs: TabResult[];
}

function iso(v: string | null | undefined): string {
  if (!v) return "";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
}

function bool(v: boolean | null | undefined): string {
  return v === null || v === undefined ? "" : v ? "TRUE" : "FALSE";
}

export async function runFullExport(): Promise<ExportResult> {
  const startedAt = new Date().toISOString();

  // If ensureTabs fails (bad creds, sheet not shared with the service
  // account, bad SHEET_ID) every write below is unreachable — report all
  // six tabs as failed with the same cause instead of throwing and losing
  // per-tab detail.
  try {
    await ensureTabs([...TABS]);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const finishedAt = new Date().toISOString();
    return {
      ok: false,
      startedAt,
      finishedAt,
      tabs: TABS.map((tab) => ({ tab, ok: false, rows: 0, error: `ensureTabs failed: ${message}` })),
    };
  }

  const opportunities = await db.listOpportunities({ includeHidden: true });

  // Confirmed/waitlist "slot" is derived, never stored — db.listSignups()
  // per opportunity is the only way to get it, so walk every opportunity.
  const perOpp = await Promise.all(
    opportunities.map(async (opp) => ({ opp, signups: await db.listSignups(opp.id) })),
  );
  const allSignups = perOpp.flatMap(({ opp, signups }) =>
    signups.map((su) => ({ su, opportunityTitle: opp.title })));

  // Every known student — from signups AND from hours entries that were
  // never tied to a signup (e.g. an admin_manual grant) — via db's own
  // listStudents(), then pull each one's full ledger.
  const students = (await db.listStudents()).filter((student) => !isAdminEmail(student.email));
  const hoursByStudent = await Promise.all(
    students.map((st) => db.getHours(st.email)),
  );
  const allHours = hoursByStudent.flatMap((h) => h.entries);

  const clubs = await db.listClubForms();
  const audit = await db.listAudit(2000);
  const leaderboard = await db.leaderboard();

  // Sequential, not Promise.all: keeps well clear of Sheets API per-second
  // rate limits and makes a failed tab's error unambiguous.
  const results: TabResult[] = [];
  results.push(await writeTab("Opportunities", opportunitiesRows(opportunities)));
  results.push(await writeTab("Signups", signupsRows(allSignups)));
  results.push(await writeTab("Hours", hoursRows(allHours)));
  results.push(await writeTab("Clubs", clubsRows(clubs)));
  results.push(await writeTab("AuditLog", auditRows(audit)));
  results.push(
    await writeTab(
      "Summary",
      summaryRows({
        exportedAt: startedAt,
        counts: {
          opportunities: opportunities.length,
          signups: allSignups.length,
          students: students.length,
          hours: allHours.length,
          clubs: clubs.length,
          auditEvents: audit.length,
        },
        leaderboard,
      }),
    ),
  );

  const finishedAt = new Date().toISOString();
  return { ok: results.every((r) => r.ok), startedAt, finishedAt, tabs: results };
}

async function writeTab(tab: TabName, rows: string[][]): Promise<TabResult> {
  try {
    await overwriteTab(tab, rows);
    return { tab, ok: true, rows: Math.max(0, rows.length - 1) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { tab, ok: false, rows: 0, error: message };
  }
}

function opportunitiesRows(opps: OpportunityWithCounts[]): string[][] {
  const header = [
    "ID", "Title", "Status", "Location", "Starts At", "Ends At", "Capacity",
    "Confirmed", "Waitlist", "Spots Left", "Hours Value", "Publish At",
    "Created By", "Created At", "Description",
  ];
  const rows = opps.map((o) => [
    o.id, o.title, o.status, o.location, iso(o.startsAt), iso(o.endsAt),
    String(o.capacity), String(o.confirmedCount), String(o.waitlistCount),
    String(o.spotsLeft), String(o.hoursValue), iso(o.publishAt ?? null),
    o.createdBy, iso(o.createdAt), o.description,
  ]);
  return [header, ...rows];
}

function signupsRows(rows: { su: ResolvedSignup; opportunityTitle: string }[]): string[][] {
  const header = [
    "Signup ID", "Opportunity ID", "Opportunity Title", "Student Email", "Student Name",
    "State", "Slot", "Position", "Attended", "Wants Reminder", "Created At",
    "State Changed By", "State Reason",
  ];
  const body = rows.map(({ su, opportunityTitle }) => [
    su.id, su.opportunityId, opportunityTitle, su.studentEmail, su.studentName,
    su.state, su.slot, String(su.position), bool(su.attended), bool(su.wantsReminder),
    iso(su.createdAt), su.stateChangedBy ?? "", su.stateReason ?? "",
  ]);
  return [header, ...body];
}

function hoursRows(entries: HoursEntry[]): string[][] {
  const header = [
    "Hours ID", "Student Email", "Student Name", "Hours", "Source",
    "Opportunity ID", "Opportunity Title", "Note", "Created By", "Created At",
  ];
  const sorted = [...entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const body = sorted.map((h) => [
    h.id, h.studentEmail, h.studentName, String(h.hours), h.source,
    h.opportunityId ?? "", h.opportunityTitle ?? "", h.note ?? "", h.createdBy, iso(h.createdAt),
  ]);
  return [header, ...body];
}

function clubsRows(clubs: ClubSubmission[]): string[][] {
  const header = [
    "ID", "Club Name", "Advisor 1", "Advisor 2", "President Name", "President Phone",
    "President Email", "Club Email", "Social Handle", "Meeting Schedule",
    "Meeting Location", "Submitted By", "School Year", "Created At",
  ];
  const body = clubs.map((c) => [
    c.id, c.clubName, c.advisor1, c.advisor2 ?? "", c.presidentName, c.presidentPhone,
    c.presidentEmail, c.clubEmail ?? "", c.socialHandle ?? "", c.meetingSchedule,
    c.meetingLocation, c.submittedBy, c.schoolYear, iso(c.createdAt),
  ]);
  return [header, ...body];
}

function auditRows(events: AuditEvent[]): string[][] {
  const header = ["ID", "At", "Actor", "Action", "Entity", "Entity ID", "Detail"];
  const body = events.map((a) => [a.id, iso(a.at), a.actor, a.action, a.entity, a.entityId, a.detail]);
  return [header, ...body];
}

function summaryRows(input: {
  exportedAt: string;
  counts: {
    opportunities: number; signups: number; students: number; hours: number;
    clubs: number; auditEvents: number;
  };
  leaderboard: Leaderboard;
}): string[][] {
  const header = [
    "Exported At", "Opportunities", "Signups", "Students", "Hours Entries",
    "Clubs", "Audit Events", "Top Earner", "Top Earner Hours", "Class Average Hours",
  ];
  const row = [
    iso(input.exportedAt),
    String(input.counts.opportunities),
    String(input.counts.signups),
    String(input.counts.students),
    String(input.counts.hours),
    String(input.counts.clubs),
    String(input.counts.auditEvents),
    input.leaderboard.topEarner?.displayName ?? "",
    input.leaderboard.topEarner ? String(input.leaderboard.topEarner.hours) : "",
    String(input.leaderboard.classAverage),
  ];
  return [header, row];
}
