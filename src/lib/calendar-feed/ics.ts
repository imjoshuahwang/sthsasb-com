// RFC 5545 calendar feed for a student's signed-up shifts (#205).
//
// Times are written as UTC instants (DTSTART:20270314T220000Z). A shift is
// stored as an instant that already resolved the school's wall clock against
// America/Los_Angeles, so converting to UTC keeps 3pm at 3pm on both sides of a
// DST change in every calendar app, and no VTIMEZONE block can drift.

export interface IcsEvent {
  /** Stable per shift: a re-import updates the entry instead of duplicating it. */
  uid: string;
  title: string;
  description: string;
  location: string;
  startsAt: string; // ISO instant
  endsAt: string; // ISO instant
  /** Waitlisted shifts are tentative until a spot opens. */
  status: "CONFIRMED" | "TENTATIVE";
}

const CRLF = "\r\n";
const encoder = new TextEncoder();

/** TEXT value escaping: backslash first, then separators and newlines. */
export function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
}

/** "20270314T220000Z" */
export function icsUtc(instant: Date | string): string {
  const d = typeof instant === "string" ? new Date(instant) : instant;
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Folds a content line to at most 75 octets per physical line (continuations
 *  start with one space), never splitting a multi-byte UTF-8 character. */
export function foldIcsLine(line: string): string {
  if (encoder.encode(line).length <= 75) return line;
  const out: string[] = [];
  let current = "";
  let used = 0;
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    // Continuation lines spend one octet on the leading space.
    const limit = out.length === 0 ? 75 : 74;
    if (used + size > limit) {
      out.push(current);
      current = "";
      used = 0;
    }
    current += ch;
    used += size;
  }
  out.push(current);
  return out.join(CRLF + " ");
}

export function buildIcs(events: IcsEvent[], opts: { name: string; now?: Date }): string {
  const stamp = icsUtc(opts.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Gatsby//sthsasb.com//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(opts.name)}`,
    "X-WR-TIMEZONE:America/Los_Angeles",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsUtc(e.startsAt)}`,
      `DTEND:${icsUtc(e.endsAt)}`,
      `SUMMARY:${escapeIcsText(e.title)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeIcsText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeIcsText(e.location)}`);
    lines.push(`STATUS:${e.status}`, "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}
