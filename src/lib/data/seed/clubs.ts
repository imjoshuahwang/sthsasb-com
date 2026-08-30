// Real 26-27 club roster, sourced from the district's "STHS 26-27 Club
// Information" Google Form responses (46 submissions as of this seed).
// clubName / advisor1 / advisor2 / presidentName / socialHandle /
// meetingSchedule / meetingLocation are copied verbatim from that sheet —
// these are exactly the fields SafeClub (see src/lib/types.ts) is allowed to
// expose on the public /clubs page, so seeding them for real gives that page
// real content instead of placeholder rows.
//
// presidentPhone and presidentEmail are deliberately NOT seeded from the
// sheet's real values (mock.ts fills in a placeholder for both — see there).
// That column is a real minor's personal cell number and/or personal email,
// which is precisely the category of data the privacy bug this wave fixes is
// about. The sheet's access is controlled by the district's Google Workspace
// sharing; a git-committed seed file is a bigger and more permanent exposure
// surface than that, and it isn't needed to make the public page or the
// dev/demo experience real — SafeClub never includes those two fields, and
// the existing mock roster above this file already keeps its precedent of
// never seeding a real student's real contact info.
//
// ADVISOR NAMES ARE THE ONE EXCEPTION TO "copied verbatim". The form's advisor
// fields are hand-typed free text, so the same teacher arrived under several
// spellings and rendered as several different people on the public /clubs page
// ("Mr. Phipps" and "Bryan Phipps" side by side; three spellings of Chang; two
// of Brendan O'Connor, one with a U+2019 curly apostrophe and one misspelled
// "O'Conner"). Those were normalized to one canonical spelling per human:
// full first name + surname, no honorific, straight apostrophe. Where the form
// gave only an honorific + surname or a truncated first name, the full name was
// taken from SEED_STAFF in ./roster.ts, which carries real district emails and
// is the authority. Nothing but spelling changed — no advisor was merged with,
// renamed to, or replaced by a different person.
//
// Ten advisor strings still do not resolve to anyone in SEED_STAFF: Andrea
// Martinez, Bill Schaefer, Bryan Reed, Huy Nguyen, Jayson Chang, Kenneth
// Williams, Krissy Dilustro, Kristi Mercurio, Mac Pham, Mr. Niazmand. These are
// left exactly as the form has them. They are NOT spelling variants of anyone on
// the roster — the district staff export simply does not contain them, and
// inventing roster rows (and therefore district email addresses, which are the
// login identity) to make an exact-match join succeed would be worse than the
// gap. Two need a human answer before anything joins on advisor identity:
//   - "Jayson Chang" advises 7 clubs out of Room 201. The only Chang in the
//     staff export is Benjamin Chang (changb@esuhsd.org), who advises Book Club
//     from the Library — a different first name, so not assumed to be him.
//     "Jason Chang" (Speech & Debate) was folded into "Jayson Chang" because
//     that club also meets in Room 201 and two teachers cannot share a
//     classroom; the "Jayson" spelling is 6 of 7 uses and is corroborated in a
//     separate free-text field ("Room 201, Jayson Chang").
//   - "Mr. Niazmand" (EconVenture, room 505) is kept with its honorific because
//     no first name exists anywhere in the data to expand it with.
export interface SeedClub {
  clubName: string;
  /** Hand-classified against CLUB_CATEGORIES (src/lib/types.ts) by reading
   *  each club's name/description — see seed commit message for the taxonomy
   *  reasoning. "Other" is a deliberate bucket, not a cop-out default. */
  category: string;
  advisor1: string;
  advisor2: string | null;
  presidentName: string;
  clubEmail: string | null;
  socialHandle: string | null;
  meetingSchedule: string;
  meetingLocation: string;
  submittedBy: string;
  createdAt: string; // ISO, from the sheet's response Timestamp column
}

export const SEED_CLUBS: SeedClub[] = [
  { clubName: "Santa Teresa Faith and Fellowship", category: "Other", advisor1: "Miriam Martinez", advisor2: null, presidentName: "Gracie Hoebel", clubEmail: "FaithandFellowshipclub@gmail.com", socialHandle: "STFaithandFellowship", meetingSchedule: "Fridays at lunch", meetingLocation: "miriam martinez classroom", submittedBy: "kumararav6934@students.esuhsd.org", createdAt: "2025-08-11T07:46:17Z" },
  { clubName: "Petals & Paragraphs", category: "Writing", advisor1: "Mac Pham", advisor2: null, presidentName: "Akshita Mishra(Tiya)", clubEmail: "petalsandparagraphssths@gmail.com", socialHandle: "@petalsandparagraphs_sths", meetingSchedule: "Every Tuesday at Lunch", meetingLocation: "Room 803, Mr. Pham's Room", submittedBy: "nguyenethan4287@students.esuhsd.org", createdAt: "2025-07-12T14:12:42Z" },
  { clubName: "Filipino Student Union", category: "Other", advisor1: "Mhalou Galendez", advisor2: null, presidentName: "Mike Ballesteros", clubEmail: "sthsfsu@gmail.com", socialHandle: "@sths_fsu", meetingSchedule: "Every other Fridays during Lunch", meetingLocation: "Rm. 511", submittedBy: "kaurprabhnoor5295@students.esuhsd.org", createdAt: "2025-08-13T15:08:54Z" },
  { clubName: "BioChemistry Club", category: "Academic", advisor1: "Krissy Dilustro", advisor2: null, presidentName: "Mike Ballesteros", clubEmail: "sths.biochem95123@gmail.com", socialHandle: "sths.biochem", meetingSchedule: "Every other Thursday during Lunch", meetingLocation: "Room 476", submittedBy: "vucatherine3281@students.esuhsd.org", createdAt: "2025-08-01T07:04:44Z" },
  { clubName: "Physics Club", category: "Academic", advisor1: "Michelle Melby", advisor2: null, presidentName: "Chithruby Jambunathan", clubEmail: "physics-club@students.esuhsd.org", socialHandle: "sths_physicsclub", meetingSchedule: "Mondays at lunch, Wednesdays at break, one more meeting TBD", meetingLocation: "412 and X101", submittedBy: "tiyamishra0505@gmail.com", createdAt: "2025-08-19T16:33:45Z" },
  { clubName: "Programming and Computing Club", category: "Academic", advisor1: "Kerry Krempasky", advisor2: null, presidentName: "Huaite Shih (Albert)", clubEmail: "sths.cscc@gmail.com", socialHandle: "sths.cscc", meetingSchedule: "Friday Lunch, TBD", meetingLocation: "Ms.Krempasky's Room 509", submittedBy: "taliyah.weisz@gmail.com", createdAt: "2025-08-18T15:11:12Z" },
  { clubName: "Spirit Leaders", category: "Other", advisor1: "Kristi Mercurio", advisor2: "Andrea Martinez", presidentName: "Katie Vaughn", clubEmail: "mercurio1217@aol.com", socialHandle: "sths_spirit", meetingSchedule: "monday 530 pmbi weekly", meetingLocation: "mpr", submittedBy: "sthsbusinessclub@gmail.com", createdAt: "2025-08-13T21:11:06Z" },
  { clubName: "Tri-M Honors Music Society", category: "Academic", advisor1: "Kenneth Williams", advisor2: null, presidentName: "Hayoung Sara Vac", clubEmail: null, socialHandle: null, meetingSchedule: "Fridays at lunch and after school", meetingLocation: "room 600 (band)", submittedBy: "sthscelebrandolatinx@gmail.com", createdAt: "2025-07-27T11:59:26Z" },
  { clubName: "Ridgeline Literary Magazine", category: "Writing", advisor1: "Dave Kenigsberg", advisor2: null, presidentName: "Ella Marcellana", clubEmail: "sths.ridgeline@gmail.com", socialHandle: "sths.ridgelinelitmag", meetingSchedule: "Every other Wednesday, during lunch", meetingLocation: "Room 313", submittedBy: "cherishthechildrenorganization@gmail.com", createdAt: "2025-07-23T22:44:07Z" },
  { clubName: "Muslim Student Association (MSA)", category: "Other", advisor1: "Jayson Chang", advisor2: null, presidentName: "Jenna Elayyan", clubEmail: "sthsmsaa@gmail.com", socialHandle: "sthsmsa", meetingSchedule: "Every other Friday at break", meetingLocation: "Room 201", submittedBy: "sthsco.26@gmail.com", createdAt: "2025-07-13T15:31:31Z" },
  { clubName: "UNICEF", category: "Volunteer", advisor1: "Gary Lum", advisor2: null, presidentName: "Kylie Nguyen", clubEmail: "unicefsths@gmail.com", socialHandle: "sthsunicef", meetingSchedule: "Every other Monday during first break", meetingLocation: "Room 206", submittedBy: "sthsco27@gmail.com", createdAt: "2025-08-14T21:07:20Z" },
  { clubName: "Business Club", category: "Academic", advisor1: "Jayson Chang", advisor2: null, presidentName: "Lenny Kim", clubEmail: "sthsbusinessclub@gmail.com", socialHandle: "Sthsbusinessclub", meetingSchedule: "Thursday & Lunch", meetingLocation: "Room 201, Jayson Chang", submittedBy: "sthsco28@gmail.com", createdAt: "2025-08-03T20:18:45Z" },
  { clubName: "Cherish the Children Organization", category: "Volunteer", advisor1: "Huy Nguyen", advisor2: null, presidentName: "Kenzie Huynh", clubEmail: "cherishthechildrenorganization@gmail.com", socialHandle: "@sths.ctco", meetingSchedule: "Every Thursday during lunch break", meetingLocation: "Room 510", submittedBy: "tricoliabigail6579@students.esuhsd.org", createdAt: "2025-08-14T14:22:20Z" },
  { clubName: "Earth2ST", category: "Volunteer", advisor1: "Jayson Chang", advisor2: null, presidentName: "Brianna Nguyen", clubEmail: "Earth2santateresa@gmail.com", socialHandle: "Instagram: @earth2st", meetingSchedule: "Wednesday Break every other week", meetingLocation: "Room 201", submittedBy: "khayonahida1863@students.esuhsd.org", createdAt: "2025-08-21T22:19:51Z" },
  { clubName: "Dentistry Club", category: "Academic", advisor1: "Katie Osdras", advisor2: null, presidentName: "Drew Holley", clubEmail: "sths.dentistry@gmail.com", socialHandle: "@sths.dentistry", meetingSchedule: "Every other Thursday at lunch", meetingLocation: "Room 406", submittedBy: "santateresacshs@gmail.com", createdAt: "2025-07-12T15:12:20Z" },
  { clubName: "FRC Team 2643 Dark Matter", category: "Academic", advisor1: "Kamini Mehta", advisor2: null, presidentName: "Alexander Dang", clubEmail: "team2643@gmail.com", socialHandle: "@sthsrobotics", meetingSchedule: "3:45 PM - 6:00 PM (Monday), 3:00 PM - 6:00 PM (Wednesday)", meetingLocation: "X101", submittedBy: "puranikstuti9372@students.esuhsd.org", createdAt: "2025-08-04T11:28:49Z" },
  { clubName: "Maker + Engineering Club", category: "Academic", advisor1: "Kevin Romero", advisor2: null, presidentName: "Adalynn Le", clubEmail: "sthsmakerclub@gmail.com", socialHandle: "@sthsmakerclub", meetingSchedule: "Tuesdays at Lunch", meetingLocation: "Rm 512", submittedBy: "patelnikhil6385@students.esuhsd.org", createdAt: "2025-08-04T12:19:14Z" },
  { clubName: "Medical Club", category: "Academic", advisor1: "Jayson Chang", advisor2: null, presidentName: "Haeun Byun", clubEmail: "sthsmedicalclub@gmail.com", socialHandle: "@sthsmedicalclub on instagram", meetingSchedule: "every other thursday during first break", meetingLocation: "rm 201 (mr chang)", submittedBy: "santateresacyber@gmail.com", createdAt: "2025-08-21T19:06:41Z" },
  { clubName: "Goalball Club", category: "Other", advisor1: "Bill Schaefer", advisor2: null, presidentName: "Tristin Chen", clubEmail: null, socialHandle: null, meetingSchedule: "Monthly during lunch", meetingLocation: "MPR or Open Classroom", submittedBy: "carrmadalynn8326@students.esuhsd.org", createdAt: "2025-10-29T12:36:38Z" },
  { clubName: "Women In STEM", category: "Academic", advisor1: "Kerry Krempasky", advisor2: null, presidentName: "Saranya Sircar", clubEmail: "sthswomeninstem@gmail.com", socialHandle: "STHSWomenInSTEM", meetingSchedule: "General meetings start every Friday right after school at 3:05", meetingLocation: "Room 509", submittedBy: "sths.dentistry@gmail.com", createdAt: "2025-08-17T18:19:54Z" },
  { clubName: "Santa Teresa High School Cycling Club", category: "Other", advisor1: "Darlene Cefalu", advisor2: null, presidentName: "Ryan Chiang / Ryan Fung", clubEmail: "sthsroadcycling@gmail.com", socialHandle: "Ryan Fung", meetingSchedule: "Tuesday Lunches", meetingLocation: "Mrs. Cefalu's room 216", submittedBy: "joglekararya3286@students.esuhsd.org", createdAt: "2025-07-18T13:21:42Z" },
  { clubName: "Celebrando Latinx", category: "Other", advisor1: "Marisol Reyes", advisor2: "Giselle Martinez", presidentName: "Emily Tran & Valentina Hernandez", clubEmail: "sthscelebrandolatinx@gmail.com", socialHandle: "Instagram: Latinxsths", meetingSchedule: "first Thursday & third thursday of the month. Once during break and once during lunch.", meetingLocation: "room 524", submittedBy: "gabrielcombellas@gmail.com", createdAt: "2025-07-07T14:54:33Z" },
  { clubName: "Traditional Competitive Cheer", category: "Other", advisor1: "Kristi Mercurio", advisor2: "Andrea Martinez", presidentName: "Nevay Lua", clubEmail: "mercuriok@esuhsd.org", socialHandle: "sths_spirit", meetingSchedule: "Mondays at 7pm", meetingLocation: "Mat Room", submittedBy: "amyedmama@gmail.com", createdAt: "2025-07-18T03:03:02Z" },
  { clubName: "Veteranarian Club", category: "Academic", advisor1: "Christine Szelong", advisor2: null, presidentName: "Rithika Raj Aramkuni", clubEmail: "sthsveteranarianclub@gmail.com", socialHandle: "https://www.instagram.com/sthsveteranarianclub/", meetingSchedule: "Wednesdays at Lunch", meetingLocation: "401", submittedBy: "alexducanhdang@gmail.com", createdAt: "2025-07-16T04:45:19Z" },
  { clubName: "Santa Teresa to Seoul (STS)", category: "Other", advisor1: "Gary Lum", advisor2: null, presidentName: "Audrey Lenguyen, Payton Himan", clubEmail: "santateresa2seoul@gmail.com", socialHandle: "@stsdanceteam on Instagram and TikTok, STS K-Pop Dance Team on YouTube", meetingSchedule: "Tuesdays during lunch", meetingLocation: "Room 206", submittedBy: "sthsasb@gmail.com", createdAt: "2025-09-22T13:10:27Z" },
  { clubName: "Drama", category: "Other", advisor1: "Bryan Reed", advisor2: null, presidentName: "Enupheya Sherman", clubEmail: "Sthsdramadepartment@gmail.com", socialHandle: "sthsdramadepartment , sthsmusicaltheater", meetingSchedule: "Tuesdays during Lunch", meetingLocation: "Theater", submittedBy: "hulsegavin9007@students.esuhsd.org", createdAt: "2025-10-14T12:25:07Z" },
  { clubName: "Speech & Debate Team", category: "Academic", advisor1: "Jayson Chang", advisor2: null, presidentName: "Shrey Gor, Manuel Searcy", clubEmail: null, socialHandle: "Instagram: sths.snd", meetingSchedule: "Wednesdays from 3:00-4:30", meetingLocation: "Room 201.", submittedBy: "searcymanuel3485@students.esuhsd.org", createdAt: "2026-08-22T15:12:55Z" },
  { clubName: "Santa Teresa People First Initiative", category: "Volunteer", advisor1: "Brendan O'Connor", advisor2: null, presidentName: "Ian Canales", clubEmail: "stpublicaid@gmail.com", socialHandle: "IG: @the.people.first.initiative", meetingSchedule: "Tuesdays @ Lunch", meetingLocation: "Room 525", submittedBy: "langekathleen5855@students.esuhsd.org", createdAt: "2025-09-17T18:19:40Z" },
  { clubName: "Interact", category: "Volunteer", advisor1: "Oscar Alfaro", advisor2: null, presidentName: "Anella Cornado", clubEmail: "interactofst@gmail.com", socialHandle: "sths.interact", meetingSchedule: "Mondays during Lunch Break", meetingLocation: "MPR", submittedBy: "madisonmatsui@gmail.com", createdAt: "2025-07-15T17:00:56Z" },
  { clubName: "California Scholarship Federation (CSF)", category: "Academic", advisor1: "Bryan Phipps", advisor2: null, presidentName: "Suhana Bordia", clubEmail: "sthscsf@gmail.com", socialHandle: "@sthscsf", meetingSchedule: "Every other Tuesday at 1st break", meetingLocation: "Room 217", submittedBy: "panovkatia@gmail.com", createdAt: "2025-07-27T12:13:22Z" },
  { clubName: "National Honors Society (NHS)", category: "Academic", advisor1: "Channy Cornejo", advisor2: null, presidentName: "Prabhnoor Kaur", clubEmail: "santateresanhs@gmail.com", socialHandle: "@st.nhs", meetingSchedule: "Every Tuesday during Lunch", meetingLocation: "MPR or Ms. Cornejo's Room 1302 (depending on availability)", submittedBy: "kaylahuynh13@gmail.com", createdAt: "2025-07-02T22:06:19Z" },
  { clubName: "American Red Cross", category: "Volunteer", advisor1: "Christine Szelong", advisor2: null, presidentName: "Prabhnoor Kaur, Stuti Puranik", clubEmail: null, socialHandle: "@sthsredcross", meetingSchedule: "Every other Monday at Break", meetingLocation: "Ms. Szelong's Room 401", submittedBy: "nguyenmaggie0681@students.esuhsd.org", createdAt: "2025-07-18T14:13:42Z" },
  { clubName: "Hands-on Healthcare", category: "Academic", advisor1: "Eric Ryan", advisor2: null, presidentName: "Madison Matsui & Riya Mohari", clubEmail: "hohc.sths@gmail.com", socialHandle: "sths.hohc", meetingSchedule: "Every other Wednesday @ lunch", meetingLocation: "Room 413", submittedBy: "matsuimadison5498@students.esuhsd.org", createdAt: "2026-08-17T12:38:19Z" },
  { clubName: "HSAFP", category: "Academic", advisor1: "Sara Bourbour", advisor2: null, presidentName: "Sieun Kwon", clubEmail: "kwonsieun9470@students.esuhsd.org", socialHandle: "@sthsHSAFP", meetingSchedule: "Thursday Lunch", meetingLocation: "402", submittedBy: "bourbours@esuhsd.org", createdAt: "2026-08-19T15:45:19Z" },
  { clubName: "Reading Club", category: "Writing", advisor1: "Christine Szelong", advisor2: null, presidentName: "Manuel Searcy", clubEmail: null, socialHandle: null, meetingSchedule: "Every Thursday during lunch.", meetingLocation: "Room 401.", submittedBy: "searcymanuel3485@students.esuhsd.org", createdAt: "2026-08-19T19:57:44Z" },
  { clubName: "EconVenture", category: "Academic", advisor1: "Mr. Niazmand", advisor2: "Jayson Chang", presidentName: "Siyan Mu", clubEmail: "musiyan1351@students.esuhsd.org", socialHandle: "econventure.sths (Instagram)", meetingSchedule: "Tuesdays at Lunch or Wednesdays at Lunch", meetingLocation: "Mr. Niazmand's room (505, Tuesdays) or Mr. Chang's room (201, Wednesdays)", submittedBy: "musiyan1351@students.esuhsd.org", createdAt: "2026-08-20T12:00:45Z" },
  { clubName: "Model United Nations", category: "Diplomacy", advisor1: "Bryan Phipps", advisor2: "Nicohle Boye-Doe", presidentName: "Siyan Mu", clubEmail: "sg@scvmun.com", socialHandle: "stmun.irc (Instagram)", meetingSchedule: "Wednesdays after school 3 to 5 PM, Thursdays at lunch.", meetingLocation: "Mr. Phipps' room (217) and Ms. Wilson's room (218)", submittedBy: "musiyan1351@students.esuhsd.org", createdAt: "2026-08-20T12:27:59Z" },
  { clubName: "History Club", category: "Academic", advisor1: "Bryan Phipps", advisor2: "Scott Young", presidentName: "Siyan Mu", clubEmail: "musiyan1351@students.esuhsd.org", socialHandle: null, meetingSchedule: "Every second Monday after 7th period", meetingLocation: "Mr. Phipps' room (217)", submittedBy: "musiyan1351@students.esuhsd.org", createdAt: "2026-08-20T12:29:12Z" },
  { clubName: "STHS Book Club", category: "Writing", advisor1: "Benjamin Chang", advisor2: null, presidentName: "Isabella Wong", clubEmail: "mercialesjulian8425@students.esuhsd.org", socialHandle: "sths_bookclub (Instagram)", meetingSchedule: "Every Tuesday during lunch", meetingLocation: "Library", submittedBy: "wongisabella8600@students.esuhsd.org", createdAt: "2026-08-20T13:46:27Z" },
  { clubName: "Biocritters", category: "Academic", advisor1: "Brendan O'Connor", advisor2: null, presidentName: "Amaris Balandra", clubEmail: "biocrittersst@gmail.com", socialHandle: "sths.biocritters (Instagram)", meetingSchedule: "Every other Wednesday at lunch", meetingLocation: "Room 525", submittedBy: "tonibalan22@gmail.com", createdAt: "2026-08-21T18:26:14Z" },
  { clubName: "Arts N Crafts", category: "Other", advisor1: "Autumn Juhl", advisor2: null, presidentName: "Kayla Nguyen, Sunny Liu", clubEmail: "artclubsths@gmail.com", socialHandle: "@sthsartncraft", meetingSchedule: "Every other Thursday at Lunch", meetingLocation: "Room 105", submittedBy: "caoemily6779@students.esuhsd.org", createdAt: "2026-08-21T18:39:32Z" },
  { clubName: "Saintly Magazine", category: "Writing", advisor1: "Brendan O'Connor", advisor2: null, presidentName: "Kayla Nguyen", clubEmail: "thesaintlymagazine@gmail.com", socialHandle: "@saintlymagazine", meetingSchedule: "Tuesdays at first break; monthly", meetingLocation: "Room 302", submittedBy: "1kaylakoala1@gmail.com", createdAt: "2026-08-22T01:38:34Z" },
  { clubName: "Women Empowerment Club", category: "Other", advisor1: "Jayson Chang", advisor2: null, presidentName: "Ajooni Mendenhall", clubEmail: "sthsweclub@gmail.com", socialHandle: "Instagram: womenempowerment.sths", meetingSchedule: "Every other Friday at Lunch", meetingLocation: "Mr. Chang's Room 201", submittedBy: "sthsweclub@gmail.com", createdAt: "2026-08-22T17:24:17Z" },
  { clubName: "Aerospace and Rocketry club", category: "Academic", advisor1: "Kerry Krempasky", advisor2: null, presidentName: "Arav Kumar", clubEmail: "arav13579kumar@gmail.com", socialHandle: "@sthsaerospace", meetingSchedule: "Wednesday every week from 3 to 3:30", meetingLocation: "Room 503", submittedBy: "arav13579kumar@gmail.com", createdAt: "2026-08-24T10:31:31Z" },
  { clubName: "CyberPatriot", category: "Academic", advisor1: "Kerry Krempasky", advisor2: null, presidentName: "Ethan Nguyen", clubEmail: "santateresacyber@gmail.com", socialHandle: "sths.cyberpatriot", meetingSchedule: "Tuesdays during 1st break", meetingLocation: "Mrs. K's room 503", submittedBy: "nguyenethan4287@students.esuhsd.org", createdAt: "2026-08-24T16:32:04Z" },
  { clubName: "D&D Club", category: "Gaming", advisor1: "Michelle Melby", advisor2: "Elizabeth Oing", presidentName: "Madalynn R. Carr", clubEmail: "sthsdndclub@gmail.com", socialHandle: "stdndofficial", meetingSchedule: "We plan to meet every week on Fridays at lunch, and starting in late October/early November offering optional after school meetings from 4:00 to 6:30", meetingLocation: "Room 315", submittedBy: "sthsdndclub@gmail.com", createdAt: "2026-08-24T16:52:13Z" },
];
