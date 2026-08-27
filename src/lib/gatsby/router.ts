// Gatsby's intent router.
//
// The brief was explicit: Gatsby is not a chat bubble in the corner, it's an
// access interface — you say what you're trying to get done and it puts you in
// front of the screen that does it. So the router is the product and the model
// is the garnish. This file resolves an intent with zero network calls; the
// model in ./model.ts only ever rewrites the *phrasing* of an answer this file
// already decided, or handles a sentence no rule matched.
//
// That ordering is what makes the daily cap survivable: hitting the cap costs
// you nicer sentences, never the ability to find anything.

import { NAV_ITEMS, SHORTCUTS } from "@/lib/nav";
import type { Role } from "@/lib/types";
import { bestScore, parseQuery } from "@/lib/search";

export interface Destination {
  label: string;
  href: string;
  why: string;
}

export interface GatsbyAnswer {
  /** Gatsby's read of the goal, echoed back so a wrong read is obvious. */
  read: string;
  /** The actual answer, when the site already knows it. */
  answer: string | null;
  destinations: Destination[];
  /** True when a model call produced the prose. False = pure rules, zero cost. */
  usedModel: boolean;
}

/** Live numbers the router is allowed to answer from directly. */
export interface GatsbyContext {
  role: Role;
  name: string;
  myHours: number;
  goalHours: number;
  semesterLabel: string;
  upcoming: { title: string; whenLabel: string; href: string }[];
  openCount: number;
  // staff-only
  zeroHoursCount?: number;
  pendingResetCount?: number;
  tabledCount?: number;
  unverifiedTodayCount?: number;
  studentCount?: number;
}

interface Rule {
  id: string;
  /** Any of these phrases anywhere in the goal fires the rule. */
  match: RegExp;
  roles?: Role[];
  build: (ctx: GatsbyContext) => Omit<GatsbyAnswer, "usedModel">;
}

const RULES: Rule[] = [
  {
    id: "hours-standing",
    match: /\b(how many hours|my hours|am i (done|good)|hours do i|enough hours|behind on hours|need more hours)\b/,
    build: (ctx) => ({
      read: "You want to know where your hours stand.",
      answer:
        ctx.myHours >= ctx.goalHours
          ? `You're at ${ctx.myHours}h for ${ctx.semesterLabel} — past the ${ctx.goalHours}h goal.`
          : `You're at ${ctx.myHours}h of ${ctx.goalHours}h for ${ctx.semesterLabel}. That's ${ctx.goalHours - ctx.myHours}h to go — about ${Math.ceil((ctx.goalHours - ctx.myHours) / 2)} more shifts.`,
      destinations: [
        { label: "My Hours", href: "/me", why: "Every entry, where it came from, and what's still pending." },
        { label: "Opportunities", href: "/", why: `${ctx.openCount} shifts open right now.` },
      ],
    }),
  },
  {
    id: "sign-up",
    match: /\b(sign ?up|volunteer|shift|get hours|earn hours|something to do|help out|what.s available)\b/,
    build: (ctx) => ({
      read: "You want to pick up a shift.",
      answer: ctx.openCount > 0
        ? `${ctx.openCount} opportunities are open. The board sorts by soonest first.`
        : "Nothing is open right now — new shifts usually post on Sunday nights.",
      destinations: [
        { label: "Opportunities", href: "/", why: "The board, with spots left on every card." },
        ...(ctx.upcoming.length
          ? [{ label: `You're already on: ${ctx.upcoming[0].title}`, href: ctx.upcoming[0].href, why: ctx.upcoming[0].whenLabel }]
          : []),
      ],
    }),
  },
  {
    id: "cancel",
    match: /\b(cancel|can.t make it|drop out|back out|unsign|remove me)\b/,
    build: (ctx) => ({
      read: "You need to get out of something you signed up for.",
      answer: ctx.upcoming.length
        ? `You have ${ctx.upcoming.length} upcoming signup${ctx.upcoming.length === 1 ? "" : "s"}. Cancel from My Hours — it frees the spot and promotes the first person waiting.`
        : "You don't have any upcoming signups to cancel.",
      destinations: [{ label: "My Hours", href: "/me", why: "Cancel button next to each upcoming signup." }],
    }),
  },
  {
    id: "verify-attendance",
    match: /\b(who (was|showed|came)|attendance|check off|verify|roll call|end of (the )?day|mark.*(present|absent))\b/,
    roles: ["staff", "admin"],
    build: (ctx) => ({
      read: "You want to confirm who actually showed up.",
      answer: ctx.unverifiedTodayCount
        ? `${ctx.unverifiedTodayCount} signup${ctx.unverifiedTodayCount === 1 ? "" : "s"} from today still ha${ctx.unverifiedTodayCount === 1 ? "s" : "ve"} no attendance mark. Nobody gets hours until you check them off.`
        : "Everything from today is already verified.",
      destinations: [
        { label: "Today", href: "/admin/today", why: "One list, one checkbox per student, hours land immediately." },
        { label: "Signups", href: "/admin/signups", why: "The same thing but organised by event, for older dates." },
      ],
    }),
  },
  {
    id: "zero-hours",
    match: /\b(zero hours|no hours|nobody.s signed|who hasn.t|behind|at risk|not participating|slack)\b/,
    roles: ["staff", "admin"],
    build: (ctx) => ({
      read: "You want the students who aren't showing up.",
      answer: `${ctx.zeroHoursCount ?? 0} of ${ctx.studentCount ?? 0} students have zero hours this semester.`,
      destinations: [
        { label: "Students with zero hours", href: "/admin/students?filter=zero", why: "Filtered roster, with a message-them action." },
        { label: "Roster", href: "/admin/students", why: "Search it by grade, period, officer or club." },
      ],
    }),
  },
  {
    id: "paperwork",
    match: /\b(rpo|purchase order|fundraiser|activation|transfer|paperwork|tabled|reimburs)\b/,
    roles: ["staff", "admin"],
    build: (ctx) => ({
      read: "You're chasing a piece of ASB paperwork.",
      answer: `${ctx.tabledCount ?? 0} item${(ctx.tabledCount ?? 0) === 1 ? " is" : "s are"} currently tabled — every one of them is blocking a club from spending money.`,
      destinations: [
        { label: "Tabled paperwork", href: "/admin/paperwork?status=tabled", why: "What's stuck and exactly why." },
        { label: "All paperwork", href: "/admin/paperwork", why: "RPOs, fundraisers, activations and transfers, by meeting." },
      ],
    }),
  },
  {
    id: "resets",
    match: /\b(password|locked out|can.t (log|sign) in|reset)\b/,
    roles: ["staff", "admin"],
    build: (ctx) => ({
      read: "Someone can't get into their account.",
      answer: `${ctx.pendingResetCount ?? 0} reset request${(ctx.pendingResetCount ?? 0) === 1 ? " is" : "s are"} waiting on you.`,
      destinations: [{ label: "Password resets", href: "/admin/resets", why: "Approve or deny, and send the student the note yourself." }],
    }),
  },
  {
    id: "delegate",
    match: /\b(delegate|assign|who can|need help with|someone to|hand (this )?off|task)\b/,
    roles: ["staff", "admin"],
    build: () => ({
      read: "You want a job off your plate and onto someone else's.",
      answer: "Delegate it as a task — the people you name get it on their dashboard and either accept or decline, so you find out before the day of.",
      destinations: [
        { label: "Delegate a task", href: "/admin/tasks?new=1", why: "Title, day, who — that's the whole form." },
        { label: "Start a group thread", href: "/admin/messages?new=1", why: "When it's a conversation, not a job." },
      ],
    }),
  },
  {
    id: "create-event",
    match: /\b(new (event|opportunity|shift)|post a|create a|add an? (event|shift)|schedule|repeat|every (monday|tuesday|wednesday|thursday|friday))\b/,
    roles: ["staff", "admin"],
    build: () => ({
      read: "You want to put something on the board.",
      answer: "Create it as a draft if the date isn't confirmed — drafts are invisible to students and live on their own tab until you open them.",
      destinations: [
        { label: "New opportunity", href: "/admin/opportunities?new=1", why: "Includes repeat-weekly, so one form makes eight Tuesdays." },
        { label: "Calendar", href: "/admin/calendar", why: "See what's already on the day before you add to it." },
      ],
    }),
  },
  {
    id: "message",
    match: /\b(message|text|tell|remind|announce|let .* know|group chat)\b/,
    build: (ctx) => ({
      read: "You want to reach people.",
      answer: ctx.role === "student"
        ? "Message your officers or Mr. Pham from the group threads you're in."
        : "Group threads keep the ask and the answer in the same place, which is the part iMessage loses.",
      destinations: [{ label: "Messages", href: "/admin/messages", why: "Groups you're in, newest first." }],
    }),
  },
  {
    id: "club",
    match: /\b(club|charter|advisor|start a club|club rush)\b/,
    build: () => ({
      read: "This is about clubs.",
      answer: "The club roster is public; the intake form replaces the old Google Form. A paper packet is still required either way.",
      destinations: [
        { label: "Clubs", href: "/clubs", why: "Active roster and the intake form." },
        { label: "Club forms", href: "/admin/clubs", why: "What's been submitted, staff only." },
      ],
    }),
  },
  {
    id: "leaderboard",
    match: /\b(leaderboard|top|who.s ahead|ranking|average)\b/,
    build: () => ({
      read: "You want to see how people compare.",
      answer: "Names on the leaderboard are first name plus last initial — never a full name, never an email.",
      destinations: [{ label: "Leaderboard", href: "/leaderboard", why: "Top earners and the class average." }],
    }),
  },
];

/** Deterministic pass. Returns null when nothing matched confidently. */
export function routeIntent(goal: string, ctx: GatsbyContext): GatsbyAnswer | null {
  const g = goal.toLowerCase();
  for (const rule of RULES) {
    if (rule.roles && !rule.roles.includes(ctx.role)) continue;
    if (rule.match.test(g)) return { ...rule.build(ctx), usedModel: false };
  }

  // Nothing semantic matched — fall back to fuzzy-matching the nav and
  // shortcut vocabulary, which still beats "I didn't understand that".
  const facets = parseQuery(goal);
  const pool = [
    ...NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(ctx.role)).map((i) => ({
      label: i.label, href: i.href, why: i.hint ?? "", terms: [i.label, i.hint ?? "", ...(i.keywords ?? [])],
    })),
    ...SHORTCUTS.filter((s) => !s.roles || s.roles.includes(ctx.role)).map((s) => ({
      label: s.label, href: s.href, why: "", terms: [s.label, ...(s.keywords ?? [])],
    })),
  ];
  const ranked = pool
    .map((p) => ({ p, score: bestScore(p.terms, facets.text || goal) }))
    .filter((x) => x.score > 0.55)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
  if (ranked.length === 0) return null;

  return {
    read: `Closest match for “${goal.trim()}”.`,
    answer: null,
    destinations: ranked.map(({ p }) => ({ label: p.label, href: p.href, why: p.why || "Matched on what you typed." })),
    usedModel: false,
  };
}

/** The list of things Gatsby can do, shown as starter chips so nobody faces an empty box. */
export function starterGoals(role: Role): string[] {
  if (role === "student") {
    return [
      "How many hours do I have left?",
      "I want to sign up for something this week",
      "I can't make my shift on Friday",
      "Where do I see the leaderboard?",
    ];
  }
  return [
    "Who showed up today?",
    "Which students have zero hours?",
    "What paperwork is tabled?",
    "I need to post the same shift every Tuesday",
    "Delegate poster setup to the juniors",
  ];
}
