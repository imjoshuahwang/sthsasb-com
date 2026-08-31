/**
 * The compact, authoritative context Gatsby receives before acting. It is
 * deliberately explicit about what is not locally verified: a bot must never
 * invent bell times, constitutional rules, or district approvals.
 */
export const schoolContext = {
  school: "Santa Teresa High School",
  program: "Associated Student Body (ASB)",
  sourceOfTruth: "This system is the source of truth for tracked events, attendance, hours, and workflow status.",
  operatingRules: [
    "Create or schedule events only with a title, location, start/end time, capacity, and hours value.",
    "Volunteer hours are earned only after attendance is confirmed or a named authorized adjustment is logged.",
    "Use the Homecoming, Rallies, and Fundraisers channels for event work; use Mr. Pham for advisor decisions.",
    "Store paperwork workflow status only; do not store student phone numbers, signatures, or file contents.",
    "When a fact is not represented in this system, ask rather than guessing.",
  ],
  knowledgeAreas: [
    "Bell schedules and campus timing",
    "ASB constitution and meeting procedures",
    "Homecoming planning, rallies, and fundraisers",
    "Volunteer staffing and hour logs",
    "Paperwork status and district guidelines",
  ],
} as const;
