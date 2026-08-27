// The v2 operations store: everything sthsasb.com learned it needed after the
// hours-tracking v1 shipped — a real roster, staff hours, password resets,
// delegated tasks, group messaging, and a status index for ASB paperwork.
//
// Why this is a separate module from `DataAPI` (./index.ts): that interface is
// the frozen contract the Supabase backend in ./supabase.ts already implements
// end to end. Widening it would mean shipping a dozen half-written Supabase
// methods alongside the working ones. This store keeps the same shape
// discipline, lives in memory behind globalThis exactly like ./mock.ts, and
// joins to the DataAPI by student email. When these domains earn their Postgres
// tables, this file is the spec for them.
//
// Seed data is real where it is public and safe: the paperwork rows and the
// meeting records below are transcribed from the ASB Paperwork Tracker and the
// official 2026-27 minutes in the STHSASB@gmail.com Drive. Student rows are
// synthetic on purpose — the same rule ./mock.ts already follows.

import type {
  AsbTask, Grade, MeetingRecord, Message, MessageGroup, OfficerRole,
  PaperworkItem, PasswordReset, StaffHoursEntry, StaffRecord, StudentRecord,
} from "../types";

interface OpsStore {
  students: Map<string, StudentRecord>;
  staff: StaffRecord[];
  staffHours: StaffHoursEntry[];
  resets: PasswordReset[];
  tasks: AsbTask[];
  groups: MessageGroup[];
  messages: Message[];
  paperwork: PaperworkItem[];
  meetings: MeetingRecord[];
  /** email -> ISO timestamps of Gatsby calls, newest last. Powers the rate cap. */
  gatsbyCalls: Map<string, string[]>;
  /** Security events surfaced to Mr. Pham in the dashboard's decisions row. */
  staffLoginAlerts: { email: string; attempts: number; at: string }[];
  seq: number;
}

const g = globalThis as unknown as { __asbOps?: OpsStore };

function nextId(s: OpsStore, prefix: string) {
  s.seq += 1;
  return `${prefix}_${s.seq.toString(36)}`;
}

// --- seed ------------------------------------------------------------------

type SeedStudent = [name: string, email: string, grade: Grade, period: number | null, officer: OfficerRole | null, officerClass: number | null, clubs: string[]];

// 40 synthetic students. Spread across grades, ASB periods 5 and 6, and a
// realistic officer slate so the roster filters, the zero-hours view and the
// heat map all have something to actually chew on.
const SEED_STUDENTS: SeedStudent[] = [
  ["Alex Tran", "atran12@students.esuhsd.org", 12, 5, "ASB President", 2027, ["Key Club"]],
  ["Bailey Lee", "blee34@students.esuhsd.org", 12, 5, "ASB Vice President", 2027, ["Model United Nations"]],
  ["Casey Nguyen", "cnguyen56@students.esuhsd.org", 11, 5, "ASB Secretary", 2028, ["Interact"]],
  ["Devan Patel", "dpatel78@students.esuhsd.org", 11, 6, "ASB Treasurer", 2028, ["EconVenture"]],
  ["Elena Garcia", "egarcia90@students.esuhsd.org", 10, 6, "Commissioner", 2029, ["Celebrando Latinx"]],
  ["Felix Kim", "fkim11@students.esuhsd.org", 12, 6, "Commissioner", 2027, ["Physics Club"]],
  ["Gia Singh", "gsingh22@students.esuhsd.org", 9, null, null, null, ["South Asian Student Association"]],
  ["Hugo Chavez-Reyes", "hchavez33@students.esuhsd.org", 10, null, null, null, ["Celebrando Latinx"]],
  ["Joshua Hwang", "hwangjoshua1918@students.esuhsd.org", 11, 5, "Class Treasurer", 2028, ["Model United Nations", "Key Club"]],
  ["Isabella Wong", "iwong44@students.esuhsd.org", 12, null, "Club Officer", null, ["STHS Book Club"]],
  ["Jordan Ruiz", "jruiz55@students.esuhsd.org", 9, null, null, null, []],
  ["Kayla Ho", "kho66@students.esuhsd.org", 10, 6, "Class President", 2029, ["Arts N Crafts"]],
  ["Liam O'Brien", "lobrien77@students.esuhsd.org", 11, null, null, null, ["Robotics"]],
  ["Maya Rodriguez", "mrodriguez88@students.esuhsd.org", 12, 5, "Class President", 2027, ["NHS"]],
  ["Noah Fischer", "nfischer99@students.esuhsd.org", 9, null, null, null, []],
  ["Olivia Park", "opark10@students.esuhsd.org", 10, 6, "Class Secretary", 2029, ["Women In STEM"]],
  ["Priya Shah", "pshah21@students.esuhsd.org", 11, 5, "Class Vice President", 2028, ["Medical Club"]],
  ["Quinn Alvarez", "qalvarez32@students.esuhsd.org", 12, null, null, null, ["Spirit Leaders"]],
  ["Riya Mohari", "rmohari43@students.esuhsd.org", 11, null, "Club Officer", null, ["Hands-on Healthcare"]],
  ["Sofia Castillo", "scastillo54@students.esuhsd.org", 9, null, null, null, ["Saintly Bake Club"]],
  ["Tyler Brooks", "tbrooks65@students.esuhsd.org", 10, null, null, null, ["Football"]],
  ["Uma Krishnan", "ukrishnan76@students.esuhsd.org", 12, 5, "Commissioner", 2027, ["Biology Olympiad"]],
  ["Victor Mendoza", "vmendoza87@students.esuhsd.org", 11, 6, null, null, ["Cross Country"]],
  ["Wendy Zhao", "wzhao98@students.esuhsd.org", 10, null, null, null, ["Math Club"]],
  ["Xavier Dunn", "xdunn19@students.esuhsd.org", 9, null, null, null, []],
  ["Yara Haddad", "yhaddad20@students.esuhsd.org", 12, 6, "Class Vice President", 2027, ["Muslim Student Association"]],
  ["Zane Whitfield", "zwhitfield31@students.esuhsd.org", 11, null, null, null, ["Cyberpatriot"]],
  ["Amara Osei", "aosei42@students.esuhsd.org", 10, 6, null, null, ["Black Student Union"]],
  ["Ben Nakamura", "bnakamura53@students.esuhsd.org", 9, null, null, null, ["Santa Teresa to Seoul"]],
  ["Chloe Duarte", "cduarte64@students.esuhsd.org", 12, 5, "Class Secretary", 2027, ["Interact"]],
  ["Diego Salas", "dsalas75@students.esuhsd.org", 11, null, null, null, ["Boys Water Polo"]],
  ["Emma Lindqvist", "elindqvist86@students.esuhsd.org", 10, null, null, null, []],
  ["Farhan Ali", "fali97@students.esuhsd.org", 9, null, null, null, ["Muslim Student Association"]],
  ["Grace Okafor", "gokafor18@students.esuhsd.org", 12, null, "Club Officer", null, ["Women Empowerment Club"]],
  ["Henry Vo", "hvo29@students.esuhsd.org", 11, 6, null, null, ["Vietnamese Student Association"]],
  ["Iris Chen", "ichen30@students.esuhsd.org", 10, null, null, null, ["Reading Club"]],
  ["Jasper Kaur", "jkaur41@students.esuhsd.org", 9, null, null, null, []],
  ["Kai Moana", "kmoana52@students.esuhsd.org", 12, 5, "Commissioner", 2027, ["Traditional Competitive Cheer"]],
  ["Lucia Ferrari", "lferrari63@students.esuhsd.org", 11, null, null, null, ["Saintly Magazine"]],
  ["Mateo Reyes", "mreyes74@students.esuhsd.org", 10, 6, null, null, ["Aerospace and Rocketry Club"]],
];

// Staff who actually appear as advisors / chaperones in the 2026-27 minutes.
const SEED_STAFF: [name: string, email: string, department: string][] = [
  ["Mac Pham", "phamma@esuhsd.org", "Activities Director"],
  ["Bryan Phipps", "phippsb@esuhsd.org", "Social Science / MUN"],
  ["Kristi Mercurio", "mercuriok@esuhsd.org", "Spirit Leaders"],
  ["Scott Young", "youngs@esuhsd.org", "Cross Country / Track"],
  ["Kerry Krempasky", "krempaskyk@esuhsd.org", "CTE / Robotics"],
  ["Jayson Chang", "changj@esuhsd.org", "Science"],
  ["Mhalou Galendez", "galendezm@esuhsd.org", "Science / FSU"],
  ["Steve Papin", "papins@esuhsd.org", "Athletics / Football"],
];

// Transcribed from the "[merged] * TRACKER" tabs of the ASB Paperwork Tracker
// 2026-2027 sheet. Amounts and tabled reasons are verbatim; the PO # column is
// empty in the source for every row, which is itself the finding (real PO
// numbers live only in the district finance clerk's separate sheet).
type SeedPaper = [kind: PaperworkItem["kind"], club: string, summary: string, amount: number | null, status: PaperworkItem["status"], meeting: number, date: string, label: string | null, tabled: string | null];
const SEED_PAPERWORK: SeedPaper[] = [
  ["rpo", "Cross Country", "Hotel rooms for SoCal invite competition", 1600, "approved", 4, "2026-08-19", "#1", null],
  ["rpo", "Cross Country", "Team invite fees for Bayland Invitational", 250, "approved", 4, "2026-08-19", "#2", null],
  ["rpo", "Girls Tennis", "Cases of tennis balls", 275, "approved", 4, "2026-08-19", "#3", null],
  ["rpo", "Filipino Student Union", "Freeze pops (reimburse Mhalou Galendez)", 15, "approved", 4, "2026-08-19", "#4", null],
  ["rpo", "Cross Country", "Bands and other training equipment", 600, "approved", 4, "2026-08-19", "#5", null],
  ["rpo", "Boys Water Polo", "Water polo suits — S & R Sport", 1300, "approved", 4, "2026-08-19", "#6", null],
  ["rpo", "Medical Club", "Materials for general meeting", 50, "approved", 4, "2026-08-19", "#7", null],
  ["rpo", "ASB Homecoming Dance", "Fans for HOCO dance (reimburse Mac Pham)", 2100, "approved", 4, "2026-08-19", "#8", null],
  ["rpo", "Football", "Helmet decals and other gear — Sports Decals Inc", 1800, "approved", 4, "2026-08-19", "#9", null],
  ["rpo", "Official Gate", "Blocks and pins", 1000, "approved", 4, "2026-08-19", "#10", null],
  ["rpo", "Football", "Knee pads — Brandu", 580, "approved", 4, "2026-08-19", "#11", null],
  ["rpo", "Spirit Leaders", "Game day supplies (reimburse Kristi Mercurio)", 2500, "approved", 4, "2026-08-19", "#12", null],
  ["rpo", "ST to Seoul", "Meeting supplies and decorations — Amazon", 1500, "approved", 4, "2026-08-19", "#13", null],
  ["rpo", "ASB Supplies", "Amazon supplies and games (reimburse Mac Pham)", 2000, "approved", 4, "2026-08-19", "#14", null],
  ["rpo", "ASB Supplies", "Electric battery for golf cart", 500, "approved", 4, "2026-08-19", "#15", null],
  ["rpo", "ASB Supplies", "Student section + spirit week activity supplies", 5000, "approved", 4, "2026-08-19", "#16", null],
  ["rpo", "Media Journalism", "Newspaper hard copy, 1st + 2nd semester — Folgers Graphics", 3000, "tabled", 3, "2026-08-12", "#21", "No club activation form on file"],
  ["rpo", "Media Journalism", "Yearbook and journalism supplies — Amazon", 2000, "tabled", 3, "2026-08-12", "#22", "No club activation form on file"],
  ["rpo", "Media Journalism", "Camera equipment, WordPress, club supplies (reimburse Joe Feldman)", 4000, "tabled", 3, "2026-08-12", "#26", "No club activation form on file"],
  ["rpo", "Robotics", "Mechanical resources (reimburse Manish Gupta)", 3000, "approved", 3, "2026-08-12", "#11", null],
  ["rpo", "Model United Nations", "Berkeley Model UN registration", 3500, "approved", 3, "2026-08-12", "#20", null],
  ["rpo", "Girls Golf", "Range balls, green fees, training aids", 3000, "approved", 3, "2026-08-12", "#2", null],
  ["rpo", "ASB Supplies", "Laminator — Amazon", 5000, "approved", 2, "2026-06-30", "#1", null],
  ["rpo", "ASB Activities", "Skinny tables for Club Rush — Amazon", 2000, "approved", 2, "2026-06-30", "#2", null],
  ["rpo", "Spirit Leaders", "Camp registration and fees — Jamz Cheer and Dance", 13500, "approved", 1, "2026-06-17", "#5", null],
  ["fundraiser", "Football", "Clothing sale on campus, 8/26/26 — spirit packs", null, "approved", 4, "2026-08-19", null, null],
  ["fundraiser", "STHS Model United Nations", "See's candy boxes, 11/1/26–1/1/27", null, "approved", 3, "2026-08-12", null, null],
  ["fundraiser", "STHS Model United Nations", "Vertical Raise online fundraiser, 8/16/26–12/1/26", null, "approved", 3, "2026-08-12", null, null],
  ["fundraiser", "Media Journalism", "Yearbook sales, 8/10/26–6/1/27 — ST Bank/online", null, "tabled", 3, "2026-08-12", null, "No club activation form on file"],
  ["fundraiser", "STHS ASB", "Merchandise, 7/30/26–6/10/27 — online / bank", null, "approved", 2, "2026-07-30", "#1", null],
  ["activation", "Science Olympiad", "Ms. Galendez / Prabhnoor Kaur — Room 511, Wednesday lunch", null, "approved", 4, "2026-08-19", "#1", null],
  ["activation", "Cherish the Children Organization", "Huy Nguyen / Kenzie Huynh — Rm 510, Thursday lunch", null, "approved", 4, "2026-08-19", "#2", null],
  ["activation", "Boys Water Polo", "Aiden Hemming / Vova Vitvitskyy — Pool, M–F 6–8:30pm", null, "approved", 4, "2026-08-19", "#3", null],
  ["activation", "Santa Teresa to Seoul", "Gary Lum / Audrey Lenguyen — Rm 206, Tuesday lunch", null, "approved", 4, "2026-08-19", "#4", null],
  ["activation", "STHS Book Club", "Benjamin Chang / Isabella Wong — Library, Tuesday lunch", null, "tabled", 4, "2026-08-19", "#5", "No club info form filled out"],
  ["activation", "Traditional Competitive Cheer", "Kristi Mercurio / Nevay Lua — Mat Room, Mondays 7pm", null, "approved", 4, "2026-08-19", "#6", null],
  ["activation", "UNICEF", "Gary Lum / Kylie Nguyen — Rm 206, alternate Mondays at break", null, "approved", 4, "2026-08-19", "#7", null],
  ["activation", "Veterinarian Club", "Christine Szelong / Rithika Aramkuni — Rm 401, Wednesday lunch", null, "approved", 4, "2026-08-19", "#8", null],
  ["activation", "Math Club", "Arsalan Niazmand / Ryan Chiang — Rm 505, Fridays after school", null, "approved", 4, "2026-08-19", "#9", null],
  ["activation", "National Honors Society", "Channy Cornejo / Prabhnoor Kaur — MPR, Tuesday lunch", null, "approved", 4, "2026-08-19", "#10", null],
  ["activation", "Celebrando Latinx", "Giselle Martinez / Emily Tran — Rm 524, alternate Thursdays", null, "approved", 4, "2026-08-19", "#11", null],
  ["activation", "Cyberpatriot", "Ms. Krempasky / Ethan Nguyen — Rm 503, Saturdays 12:30", null, "approved", 4, "2026-08-19", "#12", null],
  // Queued for Meeting 5 (2026-09-02) and not yet ruled on. These are the rows
  // the club -> activation relation exists for: three of the six are from clubs
  // with no approved activation and will be tabled unless that lands first.
  ["rpo", "Media Journalism", "Ink and toner for the newsroom printer — Amazon", 400, "submitted", 5, "2026-09-02", null, null],
  ["rpo", "STHS Book Club", "Class set of paperbacks for the fall read", 320, "submitted", 5, "2026-09-02", null, null],
  ["rpo", "Math Club", "AMC 10/12 registration for 24 students", 1150, "submitted", 5, "2026-09-02", null, null],
  ["rpo", "Cross Country", "Meet entry fees — Crystal Springs invitational", 450, "submitted", 5, "2026-09-02", null, null],
  ["fundraiser", "Women Empowerment Club", "Bake sale in the quad, 9/12/26", null, "submitted", 5, "2026-09-02", null, null],
  ["rpo", "ASB Activities", "Homecoming spirit week prizes — Amazon", 900, "submitted", 5, "2026-09-02", null, null],
  ["transfer", "ASB → Football", "Repaying loan", 10000, "approved", 4, "2026-08-19", null, null],
  ["transfer", "Orchestra Club → Tri-M Honors Music Society", "Merging the two clubs; transferring Orchestra's balance", 242, "approved", 4, "2026-08-19", null, null],
];

const MINUTES_URL = "https://docs.google.com/document/d/1JtlZ4SNRFNuwXTt5idwe8TSiJ5fkHtLz3ywEadWiN5A/edit";
const TRACKER_URL = "https://docs.google.com/spreadsheets/d/1ISvQzuU8YpiSeLewx8TNuXueh3tr7XmOus0Hguat4Zg/edit";

const SEED_MEETINGS: MeetingRecord[] = [
  { id: "mtg_4", number: 4, date: "2026-08-19", location: "ASB (803)", present: ["Pranjali", "Jack", "Haeun", "Joshua", "Nayan"], absent: [], advisor: "Mac Pham", counts: { activations: 12, rpos: 19, fundraisers: 1, transfers: 2, tabled: 1 }, docUrl: MINUTES_URL },
  { id: "mtg_3", number: 3, date: "2026-08-12", location: "ASB (803)", present: ["Pranjali", "Haeun", "Jack", "Nayan", "Josh"], absent: [], advisor: "Mac Pham", counts: { activations: 17, rpos: 30, fundraisers: 11, transfers: 0, tabled: 3 }, docUrl: MINUTES_URL },
  { id: "mtg_2", number: 2, date: "2026-07-30", location: "ASB (803)", present: ["Jack", "Pranjali", "Nayan", "Joshua", "Haeun"], absent: [], advisor: "Mac Pham", counts: { activations: 8, rpos: 5, fundraisers: 1, transfers: 0, tabled: 0 }, docUrl: MINUTES_URL },
  { id: "mtg_1", number: 1, date: "2026-06-17", location: "ASB (803)", present: ["Jack", "Pranjali", "Haeun", "Nayan"], absent: ["Joshua"], advisor: "Mr. Pham", counts: { activations: 7, rpos: 7, fundraisers: 0, transfers: 0, tabled: 0 }, docUrl: MINUTES_URL },
];

function seed(): OpsStore {
  const s: OpsStore = {
    students: new Map(), staff: [], staffHours: [], resets: [], tasks: [],
    groups: [], messages: [], paperwork: [], meetings: SEED_MEETINGS,
    gatsbyCalls: new Map(), staffLoginAlerts: [], seq: 2000,
  };

  for (const [name, email, grade, period, officerRole, officerClass, clubs] of SEED_STUDENTS) {
    s.students.set(email, {
      email, name, grade, period, officerRole, officerClass, clubs,
      createdAt: "2026-08-10T16:00:00Z", notes: null, phone: null,
    });
  }
  for (const [name, email, department] of SEED_STAFF) s.staff.push({ name, email, department });

  const hrs: [string, number, string][] = [
    ["phippsb@esuhsd.org", 6, "Chaperoned the MUN overnight at Gunn"],
    ["mercuriok@esuhsd.org", 4, "Home opener sideline supervision"],
    ["youngs@esuhsd.org", 3, "Cross country meet transport"],
    ["papins@esuhsd.org", 5, "Football gate + parking"],
    ["changj@esuhsd.org", 2, "Club Rush table supervision"],
  ];
  for (const [email, hours, note] of hrs) {
    const st = s.staff.find((x) => x.email === email)!;
    s.staffHours.push({
      id: nextId(s, "sh"), staffEmail: email, staffName: st.name, hours, note,
      createdBy: "phamma@esuhsd.org", createdAt: "2026-08-22T22:00:00Z",
    });
  }

  const resets: [string, string, PasswordReset["status"]][] = [
    ["jruiz55@students.esuhsd.org", "Can't get in — says wrong password after the summer reset", "pending"],
    ["nfischer99@students.esuhsd.org", "New student, never had an account", "pending"],
    ["xdunn19@students.esuhsd.org", "Locked out on the Chromebook in the library", "pending"],
    ["gsingh22@students.esuhsd.org", "Forgot password before Club Rush signups", "approved"],
  ];
  for (const [email, reason, status] of resets) {
    const st = s.students.get(email)!;
    s.resets.push({
      id: nextId(s, "pw"), studentEmail: email, studentName: st.name, reason, status,
      requestedAt: "2026-08-25T18:20:00Z",
      decidedAt: status === "pending" ? null : "2026-08-25T20:00:00Z",
      decidedBy: status === "pending" ? null : "phamma@esuhsd.org",
      message: status === "pending" ? null : "Reset to the default password. Sign in and change it.",
    });
  }

  for (const [kind, club, summary, amount, status, meetingNumber, meetingDate, asbLabel, tabledReason] of SEED_PAPERWORK) {
    s.paperwork.push({
      id: nextId(s, "pk"), kind, club, summary, amount, status, meetingNumber, meetingDate,
      asbLabel, poNumber: null, tabledReason, submittedBy: "sthsasb@gmail.com",
      createdAt: `${meetingDate}T12:00:00Z`, sourceUrl: TRACKER_URL,
    });
  }

  const groups: [string, MessageGroup["kind"], string[]][] = [
    ["ASB Exec Council", "committee", ["atran12@students.esuhsd.org", "blee34@students.esuhsd.org", "cnguyen56@students.esuhsd.org", "dpatel78@students.esuhsd.org", "phamma@esuhsd.org"]],
    ["Class of 2029 Officers", "class", ["kho66@students.esuhsd.org", "opark10@students.esuhsd.org", "egarcia90@students.esuhsd.org"]],
    ["Homecoming Committee", "committee", ["maya", "atran12@students.esuhsd.org", "qalvarez32@students.esuhsd.org", "hwangjoshua1918@students.esuhsd.org", "phamma@esuhsd.org"]],
    ["Club Presidents", "club", ["iwong44@students.esuhsd.org", "rmohari43@students.esuhsd.org", "gokafor18@students.esuhsd.org"]],
  ];
  for (const [name, kind, memberEmails] of groups) {
    s.groups.push({
      id: nextId(s, "gr"), name, kind,
      memberEmails: memberEmails.filter((e) => e.includes("@")),
      createdBy: "phamma@esuhsd.org", createdAt: "2026-08-18T17:00:00Z",
    });
  }
  const exec = s.groups[0], hoco = s.groups[2];
  const msgs: [string, string, string, string][] = [
    [exec.id, "atran12@students.esuhsd.org", "Alex Tran", "Do we have the cash box for the game Friday or does that need an RPO?"],
    [exec.id, "phamma@esuhsd.org", "Mac Pham", "Cash box is in 803. RPO only if you're buying something."],
    [hoco.id, "hwangjoshua1918@students.esuhsd.org", "Joshua Hwang", "Poster paint is out. Can someone pick more up before Wednesday?"],
    [hoco.id, "qalvarez32@students.esuhsd.org", "Quinn Alvarez", "I can go after practice if someone covers the receipt."],
  ];
  msgs.forEach(([groupId, authorEmail, authorName, body], i) => {
    s.messages.push({
      id: nextId(s, "ms"), groupId, authorEmail, authorName, body,
      createdAt: `2026-08-25T2${i}:05:00Z`,
    });
  });

  const tasks: [string, string, string, string[], AsbTask["status"]][] = [
    ["Hang Club Rush signage", "Six posters: quad entrance, 800 wing, gym breezeway, front office, cafeteria, library.", "2026-08-27", ["atran12@students.esuhsd.org", "hwangjoshua1918@students.esuhsd.org"], "accepted"],
    ["Count and label the cash box", "Start float is $150 in fives and ones. Photograph the count sheet.", "2026-08-28", ["dpatel78@students.esuhsd.org"], "offered"],
    ["Confirm HOCO fan delivery", "RPO #8 from Meeting 4 — check the shipment against the packing slip.", "2026-08-28", ["blee34@students.esuhsd.org"], "offered"],
    ["Break down Club Rush tables", "All 12 skinny tables back to the 803 storage closet.", "2026-08-28", [], "unassigned"],
    ["Collect club activation forms still missing", "Book Club and Media Journalism are both tabled for this.", "2026-08-31", ["cnguyen56@students.esuhsd.org"], "accepted"],
  ];
  for (const [title, detail, dueOn, assigneeEmails, status] of tasks) {
    s.tasks.push({
      id: nextId(s, "tk"), title, detail, dueOn, assigneeEmails, groupId: null, status,
      createdBy: "phamma@esuhsd.org", createdAt: "2026-08-24T19:00:00Z",
      acceptedBy: status === "accepted" ? [...assigneeEmails] : [],
      declinedBy: [], completedAt: null, completedBy: null, opportunityId: null,
    });
  }
  return s;
}

function store(): OpsStore {
  if (!g.__asbOps) g.__asbOps = seed();
  // Hot reload preserves the prior global store. Backfill new slices so a
  // server that was already running before this feature doesn't crash mid-run.
  if (!g.__asbOps.staffLoginAlerts) g.__asbOps.staffLoginAlerts = [];
  return g.__asbOps;
}

// --- api -------------------------------------------------------------------

/** Per-person and per-day ceilings on Gatsby calls. Deliberately low: Gatsby runs on a free model and is a navigator, not a chatbot to hang out in. */
export const GATSBY_DAILY_PER_USER = 25;
export const GATSBY_DAILY_TOTAL = 400;

export const ops = {
  // -- roster --
  /** Idempotent: called on every sign-in so an account always has a roster row. */
  ensureStudent(input: { email: string; name: string }): StudentRecord {
    const s = store();
    const email = input.email.trim().toLowerCase();
    const existing = s.students.get(email);
    if (existing) {
      // A student who signs in with a fuller name than we had wins — the whole
      // point of requiring a real full name at sign-in.
      if (input.name.trim().length > existing.name.length) existing.name = input.name.trim();
      return existing;
    }
    const rec: StudentRecord = {
      email, name: input.name.trim(), grade: 9, period: null, officerRole: null,
      officerClass: null, clubs: [], createdAt: new Date().toISOString(), notes: null, phone: null,
    };
    s.students.set(email, rec);
    return rec;
  },
  listStudents(): StudentRecord[] {
    return [...store().students.values()].sort((a, b) => a.name.localeCompare(b.name));
  },
  getStudent(email: string): StudentRecord | null {
    return store().students.get(email.trim().toLowerCase()) ?? null;
  },
  updateStudent(email: string, patch: Partial<StudentRecord>): StudentRecord | null {
    const rec = store().students.get(email.trim().toLowerCase());
    if (!rec) return null;
    Object.assign(rec, patch, { email: rec.email, createdAt: rec.createdAt });
    return rec;
  },

  // -- staff --
  listStaff(): StaffRecord[] {
    return [...store().staff].sort((a, b) => a.name.localeCompare(b.name));
  },
  listStaffHours(): StaffHoursEntry[] {
    return [...store().staffHours].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  addStaffHours(input: { staffEmail: string; staffName: string; hours: number; note: string; actor: string }): StaffHoursEntry {
    const s = store();
    const entry: StaffHoursEntry = {
      id: nextId(s, "sh"), staffEmail: input.staffEmail, staffName: input.staffName,
      hours: input.hours, note: input.note, createdBy: input.actor,
      createdAt: new Date().toISOString(),
    };
    s.staffHours.push(entry);
    if (!s.staff.some((x) => x.email === input.staffEmail)) {
      s.staff.push({ email: input.staffEmail, name: input.staffName, department: "—" });
    }
    return entry;
  },

  // -- password resets --
  listResets(): PasswordReset[] {
    return [...store().resets].sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  },
  requestReset(input: { studentEmail: string; studentName: string; reason: string }): PasswordReset {
    const s = store();
    const reset: PasswordReset = {
      id: nextId(s, "pw"), studentEmail: input.studentEmail, studentName: input.studentName,
      reason: input.reason, status: "pending", requestedAt: new Date().toISOString(),
      decidedAt: null, decidedBy: null, message: null,
    };
    s.resets.unshift(reset);
    return reset;
  },
  decideReset(input: { id: string; status: "approved" | "denied"; actor: string; message: string }): PasswordReset | null {
    const reset = store().resets.find((r) => r.id === input.id);
    if (!reset) return null;
    reset.status = input.status;
    reset.decidedAt = new Date().toISOString();
    reset.decidedBy = input.actor;
    reset.message = input.message;
    return reset;
  },

  // -- tasks --
  listTasks(): AsbTask[] {
    return [...store().tasks].sort((a, b) => a.dueOn.localeCompare(b.dueOn));
  },
  createTask(input: Omit<AsbTask, "id" | "createdAt" | "acceptedBy" | "declinedBy" | "completedAt" | "completedBy">): AsbTask {
    const s = store();
    const task: AsbTask = {
      ...input, id: nextId(s, "tk"), createdAt: new Date().toISOString(),
      acceptedBy: [], declinedBy: [], completedAt: null, completedBy: null,
    };
    s.tasks.push(task);
    return task;
  },
  respondToTask(input: { id: string; email: string; accept: boolean }): AsbTask | null {
    const task = store().tasks.find((t) => t.id === input.id);
    if (!task) return null;
    task.acceptedBy = task.acceptedBy.filter((e) => e !== input.email);
    task.declinedBy = task.declinedBy.filter((e) => e !== input.email);
    if (input.accept) task.acceptedBy.push(input.email);
    else task.declinedBy.push(input.email);
    if (task.status !== "done") task.status = task.acceptedBy.length > 0 ? "accepted" : "declined";
    return task;
  },
  completeTask(input: { id: string; actor: string; done: boolean }): AsbTask | null {
    const task = store().tasks.find((t) => t.id === input.id);
    if (!task) return null;
    if (input.done) {
      task.status = "done";
      task.completedAt = new Date().toISOString();
      task.completedBy = input.actor;
    } else {
      task.status = task.acceptedBy.length ? "accepted" : task.assigneeEmails.length ? "offered" : "unassigned";
      task.completedAt = null;
      task.completedBy = null;
    }
    return task;
  },

  // -- messaging --
  listGroups(forEmail?: string): MessageGroup[] {
    const all = [...store().groups];
    if (!forEmail) return all;
    return all.filter((gr) => gr.memberEmails.includes(forEmail));
  },
  getGroup(id: string): MessageGroup | null {
    return store().groups.find((gr) => gr.id === id) ?? null;
  },
  createGroup(input: Omit<MessageGroup, "id" | "createdAt">): MessageGroup {
    const s = store();
    const group: MessageGroup = { ...input, id: nextId(s, "gr"), createdAt: new Date().toISOString() };
    s.groups.push(group);
    return group;
  },
  listMessages(groupId: string): Message[] {
    return store().messages
      .filter((m) => m.groupId === groupId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  },
  postMessage(input: Omit<Message, "id" | "createdAt">): Message {
    const s = store();
    const msg: Message = { ...input, id: nextId(s, "ms"), createdAt: new Date().toISOString() };
    s.messages.push(msg);
    return msg;
  },

  // -- paperwork --
  listPaperwork(): PaperworkItem[] {
    return [...store().paperwork].sort(
      (a, b) => (b.meetingDate ?? "").localeCompare(a.meetingDate ?? "") || a.club.localeCompare(b.club),
    );
  },
  listMeetings(): MeetingRecord[] {
    return [...store().meetings].sort((a, b) => b.date.localeCompare(a.date));
  },

  // -- gatsby metering --
  /** Returns null when the call is allowed, or a human-readable reason when it isn't. */
  checkGatsbyBudget(email: string): string | null {
    const s = store();
    const today = new Date().toISOString().slice(0, 10);
    const mine = (s.gatsbyCalls.get(email) ?? []).filter((t) => t.startsWith(today));
    if (mine.length >= GATSBY_DAILY_PER_USER) {
      return `You've used Gatsby ${GATSBY_DAILY_PER_USER} times today — that's the daily cap. Everything Gatsby does, the menus do too.`;
    }
    let total = 0;
    for (const list of s.gatsbyCalls.values()) total += list.filter((t) => t.startsWith(today)).length;
    if (total >= GATSBY_DAILY_TOTAL) {
      return "Gatsby has hit the site-wide daily limit. It'll reset tomorrow — the rest of the site is unaffected.";
    }
    return null;
  },
  recordGatsbyCall(email: string): void {
    const s = store();
    const list = s.gatsbyCalls.get(email) ?? [];
    list.push(new Date().toISOString());
    s.gatsbyCalls.set(email, list);
  },
  gatsbyUsage(email: string): { used: number; limit: number } {
    const today = new Date().toISOString().slice(0, 10);
    const mine = (store().gatsbyCalls.get(email) ?? []).filter((t) => t.startsWith(today));
    return { used: mine.length, limit: GATSBY_DAILY_PER_USER };
  },

  // -- security audit --
  /** The file-backed credential store decides when this fires; ops makes it visible to Mr. Pham. */
  recordStaffLoginAlert(email: string, attempts: number): void {
    const s = store();
    if (s.staffLoginAlerts.some((event) => event.email === email && event.attempts === attempts)) return;
    s.staffLoginAlerts.unshift({ email, attempts, at: new Date().toISOString() });
  },
  listStaffLoginAlerts(): { email: string; attempts: number; at: string }[] {
    return [...store().staffLoginAlerts];
  },
};
