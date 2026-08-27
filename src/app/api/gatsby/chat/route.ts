// Gatsby's chat endpoint. Rules first, model second, cap always.

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
import { buildClubStandings, requestsAtRisk } from "@/lib/clubs";
import { currentSemester, roundUpHours } from "@/lib/hours";
import { formatOpportunityWhen } from "@/components/cards/opportunity-format";
import { routeIntent, type GatsbyAnswer, type GatsbyContext } from "@/lib/gatsby/router";
import { GATSBY_SYSTEM, askModel, gatsbyConfigured } from "@/lib/gatsby/model";

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const body = await req.json().catch(() => null);
  const goal = String(body?.goal ?? "").trim().slice(0, 400);
  if (goal.length < 2) return NextResponse.json({ error: "Tell Gatsby what you're trying to do." }, { status: 400 });

  const ctx = await buildContext(session.email, session.name, session.role);

  // A student can use Gatsby for their own information, never as a back door
  // into the roster. Detect names before routing or contacting a model.
  const retrieval = await buildRetrieval(goal, session.email, session.role);
  if (retrieval.privacyAnswer) {
    return NextResponse.json({ ...retrieval.privacyAnswer, note: null, usage: ops.gatsbyUsage(session.email) });
  }

  // 1. Rules. Free, instant, and correct by construction.
  const routed = routeIntent(goal, ctx);

  // 2. Model, only to write nicer prose or to catch a sentence no rule knew.
  //    The budget check happens here and not before, so a rules-only answer
  //    never spends anyone's daily allowance.
  let answer: GatsbyAnswer;
  let note: string | null = null;
  let model: string | undefined;

  const needsModel = !routed || routed.answer === null || retrieval.shouldUseModel;
  if (needsModel && gatsbyConfigured()) {
    const blocked = ops.checkGatsbyBudget(session.email);
    if (blocked) {
      note = blocked;
      answer = routed ?? fallback(goal);
    } else {
      ops.recordGatsbyCall(session.email);
      const reply = await askModel(GATSBY_SYSTEM, promptFor(goal, ctx, routed, retrieval.lines));
      model = reply?.model;
      answer = reply
        ? { read: routed?.read ?? "Here's my read.", answer: reply.text, destinations: routed?.destinations ?? fallback(goal).destinations, usedModel: true }
        : routed ?? fallback(goal);
      if (!reply) note = "Gatsby's model didn't answer, so this is the built-in routing.";
    }
  } else {
    answer = routed ?? fallback(goal);
    if (!routed && !gatsbyConfigured()) {
      note = "Gatsby's model isn't configured on this deployment — routing only.";
    }
  }

  return NextResponse.json({ ...answer, model, note, usage: ops.gatsbyUsage(session.email) });
}

function fallback(goal: string): GatsbyAnswer {
  return {
    read: `I didn't recognise “${goal}”.`,
    answer: "Try naming the thing you want — hours, a shift, attendance, paperwork, a password reset, or a person.",
    destinations: [
      { label: "Dashboard", href: "/dashboard", why: "Everything that needs you, on one screen." },
      { label: "Opportunities", href: "/", why: "The signup board." },
    ],
    usedModel: false,
  };
}

function promptFor(goal: string, ctx: GatsbyContext, routed: GatsbyAnswer | null, retrieval: string[]): string {
  const lines = [
    "CONTEXT (the only facts you may use):",
    `- Person: ${ctx.name}, role ${ctx.role}`,
    `- Semester: ${ctx.semesterLabel}, goal ${ctx.goalHours} hours`,
    `- Their hours: ${ctx.myHours}`,
    `- Open opportunities right now: ${ctx.openCount}`,
    `- Their upcoming signups: ${ctx.upcoming.map((u) => `${u.title} (${u.whenLabel})`).join("; ") || "none"}`,
  ];
  if (ctx.role !== "student") {
    lines.push(
      `- Students on the roster: ${ctx.studentCount}`,
      `- Students with zero hours: ${ctx.zeroHoursCount}`,
      `- Password resets pending: ${ctx.pendingResetCount}`,
      `- Paperwork items tabled: ${ctx.tabledCount}`,
      `- Today's signups still unverified: ${ctx.unverifiedTodayCount}`,
    );
  }
  if (routed) {
    lines.push(`- Where I am already sending them: ${routed.destinations.map((d) => d.label).join(", ")}`);
  }
  if (retrieval.length) lines.push("", "LIVE DATA (authoritative for this answer):", ...retrieval.map((line) => `- ${line}`));
  lines.push("", `GOAL: ${goal}`, "", "Answer in at most three sentences. Do not list the links — they are shown separately.");
  return lines.join("\n");
}

type Retrieval = { lines: string[]; shouldUseModel: boolean; privacyAnswer: GatsbyAnswer | null };

function words(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(Boolean);
}

function matchesStudentQuestion(goal: string, name: string) {
  const question = new Set(words(goal));
  const nameWords = words(name);
  return nameWords.length > 0 && nameWords.every((word) => question.has(word)) || (nameWords[0]?.length > 2 && question.has(nameWords[0]));
}

async function buildRetrieval(goal: string, email: string, role: GatsbyContext["role"]): Promise<Retrieval> {
  const lines: string[] = [];
  const roster = ops.listStudents();
  const namedStudents = roster.filter((student) => matchesStudentQuestion(goal, student.name));

  if (role === "student" && namedStudents.some((student) => student.email !== email)) {
    return {
      lines, shouldUseModel: false,
      privacyAnswer: {
        read: "You're asking about another student's private record.",
        answer: "I can only show your own hours and signups. The leaderboard is the approved first-name-only way to see how people compare.",
        destinations: [{ label: "Leaderboard", href: "/leaderboard", why: "First names only, with no private records." }],
        usedModel: false,
      },
    };
  }
  if (role !== "admin") return { lines, shouldUseModel: false, privacyAnswer: null };

  const lower = goal.toLowerCase();
  const opportunities = await db.listOpportunities({ includeHidden: true });
  const needsRoster = /\b(student|roster|zero hours|no hours|who|grade|period|officer|casey|hours does)\b/.test(lower);
  if (needsRoster) {
    const [studentsWithHours, signupsByOpportunity] = await Promise.all([
      db.listStudents(),
      Promise.all(opportunities.map((opportunity) => db.listSignups(opportunity.id))),
    ]);
    const totals = new Map(studentsWithHours.map((student) => [student.email, student.totalHours]));
    const signupCounts = new Map<string, number>();
    for (const signups of signupsByOpportunity) {
      for (const signup of signups) signupCounts.set(signup.studentEmail, (signupCounts.get(signup.studentEmail) ?? 0) + 1);
    }
    const rows = roster.slice(0, 40).map((student) =>
      `${student.name} | grade ${student.grade} | period ${student.period ?? "—"} | ${student.officerRole ?? "no officer role"} | ${roundUpHours(totals.get(student.email) ?? 0)}h | ${signupCounts.get(student.email) ?? 0} signups`,
    );
    lines.push(`ROSTER (${rows.length} students): ${rows.join("; ")}`);
  }

  for (const student of namedStudents.slice(0, 2)) {
    const [hours, signups] = await Promise.all([db.getHours(student.email), db.listSignupsForStudent(student.email)]);
    const history = hours.entries.slice(0, 12).map((entry) => `${entry.hours}h ${entry.opportunityTitle ?? entry.note ?? "manual adjustment"}`).join(", ") || "none";
    const upcoming = signups
      .filter((signup) => signup.state === "active" && new Date(signup.opportunity.startsAt).getTime() >= Date.now())
      .slice(0, 8)
      .map((signup) => signup.opportunity.title)
      .join(", ") || "none";
    lines.push(`${student.name}'s record: ${roundUpHours(hours.total)}h total; history ${history}; upcoming signups ${upcoming}.`);
  }

  if (/\b(shift|signup|opportunit|event|capacity|waitlist|open)\b/.test(lower)) {
    const open = opportunities.filter((opportunity) => opportunity.status === "open").slice(0, 40);
    lines.push(`OPEN OPPORTUNITIES (${open.length}): ${open.map((opportunity) => `${opportunity.title} | ${opportunity.startsAt} | ${opportunity.confirmedCount}/${opportunity.capacity} filled | ${opportunity.waitlistCount} waitlisted`).join("; ") || "none"}`);
    const namedShift = opportunities.find((opportunity) => lower.includes(opportunity.title.toLowerCase()));
    if (namedShift) {
      const signups = await db.listSignups(namedShift.id);
      lines.push(`${namedShift.title} signups: ${signups.slice(0, 40).map((signup) => `${signup.studentName} (${signup.slot})`).join(", ") || "none"}.`);
    }
  }

  if (/\b(club|activation|blocked|paperwork|at risk)\b/.test(lower)) {
    const standings = buildClubStandings(ops.listPaperwork(), await db.listClubForms());
    const atRisk = requestsAtRisk(standings);
    lines.push(`CLUBS BLOCKED ON ACTIVATION (${atRisk.length} requests): ${atRisk.slice(0, 40).map((request) => `${request.standing.club}: ${request.item.summary}`).join("; ") || "none"}`);
  }

  return { lines, shouldUseModel: lines.length > 0, privacyAnswer: null };
}

async function buildContext(email: string, name: string, role: GatsbyContext["role"]): Promise<GatsbyContext> {
  const nowIso = new Date().toISOString();
  const semester = currentSemester(nowIso);
  const [{ total }, mySignups, opportunities] = await Promise.all([
    db.getHours(email),
    db.listSignupsForStudent(email),
    db.listOpportunities(),
  ]);

  const now = Date.now();
  const upcoming = mySignups
    .filter((s) => new Date(s.opportunity.startsAt).getTime() >= now)
    .sort((a, b) => a.opportunity.startsAt.localeCompare(b.opportunity.startsAt))
    .slice(0, 3)
    .map((s) => ({
      title: s.opportunity.title,
      whenLabel: formatOpportunityWhen(s.opportunity.startsAt, s.opportunity.endsAt),
      href: `/o/${s.opportunityId}`,
    }));

  const ctx: GatsbyContext = {
    role, name,
    myHours: roundUpHours(total),
    goalHours: semester.hoursGoal,
    semesterLabel: semester.label,
    upcoming,
    openCount: opportunities.filter((o) => o.status === "open").length,
  };

  if (role !== "student") {
    const [withHours, rosterStudents] = [await db.listStudents(), ops.listStudents()];
    const hoursByEmail = new Map(withHours.map((s) => [s.email, s.totalHours]));
    ctx.studentCount = rosterStudents.length;
    ctx.zeroHoursCount = rosterStudents.filter((s) => (hoursByEmail.get(s.email) ?? 0) <= 0).length;
    ctx.pendingResetCount = ops.listResets().filter((r) => r.status === "pending").length;
    ctx.tabledCount = ops.listPaperwork().filter((p) => p.status === "tabled").length;

    const today = new Date().toISOString().slice(0, 10);
    let unverified = 0;
    for (const o of opportunities) {
      if (!o.startsAt.startsWith(today)) continue;
      const signups = await db.listSignups(o.id);
      unverified += signups.filter((s) => s.attended === null).length;
    }
    ctx.unverifiedTodayCount = unverified;
  }

  return ctx;
}
