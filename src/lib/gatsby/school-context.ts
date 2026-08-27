/**
 * The compact, authoritative context Gatsby receives before acting. It is
 * deliberately explicit about what is not locally verified: a bot must never
 * invent bell times, constitutional rules, or district approvals.
 */
export const STHS_GOOGLE_DRIVE_URL = process.env.STHS_GOOGLE_DRIVE_URL ?? "https://drive.google.com/";

export const schoolContext = {
  school: "Santa Teresa High School",
  program: "Associated Student Body (ASB)",
  driveUrl: STHS_GOOGLE_DRIVE_URL,
  sourceOfTruth: "The shared STHS Google Drive holds current bell schedules, ASB constitution, event plans, and district forms.",
  operatingRules: [
    "Create or schedule events only with a title, location, start/end time, capacity, and hours value.",
    "Volunteer hours are earned only after attendance is confirmed or a named authorized adjustment is logged.",
    "Use the Homecoming, Rallies, and Fundraisers channels for event work; use Mr. Pham for advisor decisions.",
    "Store paperwork workflow status and a Drive link, not student phone numbers, signatures, or file contents.",
    "When a current bell schedule, constitution rule, or approval is needed, open the authoritative Drive item and ask rather than guessing.",
  ],
  knowledgeAreas: [
    "Bell schedules and campus timing",
    "ASB constitution and meeting procedures",
    "Homecoming planning, rallies, and fundraisers",
    "Volunteer staffing and hour logs",
    "Paperwork status and district guidelines",
  ],
} as const;
