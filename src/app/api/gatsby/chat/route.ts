// Gatsby's chat endpoint. Rules first, model second, cap always.

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { ops } from "@/lib/data/ops";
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

  // 1. Rules. Free, instant, and correct by construction.
  const routed = routeIntent(goal, ctx);

  // 2. Model, only to write nicer prose or to catch a sentence no rule knew.
  //    The budget check happens here and not before, so a rules-only answer
  //    never spends anyone's daily allowance.
  let answer: GatsbyAnswer;
  let note: string | null = null;

  const needsModel = !routed || routed.answer === null;
  if (needsModel && gatsbyConfigured()) {
    const blocked = ops.checkGatsbyBudget(session.email);
    if (blocked) {
      note = blocked;
      answer = routed ?? fallback(goal);
    } else {
      ops.recordGatsbyCall(session.email);
      const reply = await askModel(GATSBY_SYSTEM, promptFor(goal, ctx, routed));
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

  return NextResponse.json({ ...answer, note, usage: ops.gatsbyUsage(session.email) });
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

function promptFor(goal: string, ctx: GatsbyContext, routed: GatsbyAnswer | null): string {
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
  lines.push("", `GOAL: ${goal}`, "", "Answer in at most three sentences. Do not list the links — they are shown separately.");
  return lines.join("\n");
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
