// Add-to-calendar for a signup.
//
// A student who "forgot" is usually a student whose commitment lived only on a
// web page they had to remember to open. An .ics file moves it into the thing
// that already interrupts them. Two forms:
//   /api/ics?signup=<id>  — one event
//   /api/ics              — every upcoming signup the caller has
//
// Only ever the caller's own signups: the route reads the session and filters
// by it rather than trusting the id in the query string.

import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { roundUpHours } from "@/lib/hours";

function icsTime(iso: string): string {
  return `${new Date(iso).toISOString().replace(/[-:]/g, "").split(".")[0]}Z`;
}

/** RFC 5545 requires escaping these in TEXT values, and folding long lines. */
function esc(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });

  const wanted = req.nextUrl.searchParams.get("signup");
  const signups = await db.listSignupsForStudent(session.email);
  const chosen = wanted ? signups.filter((s) => s.id === wanted) : signups;
  if (chosen.length === 0) {
    return NextResponse.json({ error: "No matching signup." }, { status: 404 });
  }

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//sthsasb.com//ASB Signups//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
  ];
  for (const s of chosen) {
    const o = s.opportunity;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${s.id}@sthsasb.com`,
      `DTSTAMP:${icsTime(new Date().toISOString())}`,
      `DTSTART:${icsTime(o.startsAt)}`,
      `DTEND:${icsTime(o.endsAt)}`,
      `SUMMARY:${esc(`ASB — ${o.title}${s.slot === "waitlist" ? " (waitlist)" : ""}`)}`,
      `LOCATION:${esc(o.location)}`,
      `DESCRIPTION:${esc(`${o.description}\n\nWorth ${roundUpHours(o.hoursValue)} hours once an adult confirms you were there.`)}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT60M",
      "ACTION:DISPLAY",
      `DESCRIPTION:${esc(`${o.title} starts in an hour`)}`,
      "END:VALARM",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");

  return new NextResponse(lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="asb-${wanted ? "shift" : "signups"}.ics"`,
    },
  });
}
