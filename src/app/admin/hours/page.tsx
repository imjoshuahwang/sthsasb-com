import { db } from "@/lib/data";
import { getCachedRosterHours } from "@/lib/data/admin-cache";
import { HoursSheet } from "@/components/admin/hours-sheet";
import { isStudentEmail, properName } from "@/lib/students";

// Roster comes from getCachedRosterHours(), i.e. db.listStudents(): the union of everyone who has ever
// signed up OR received hours, so manually-awarded students appear too.
// isStudent is resolved here because the domain rule lives in a server-only
// env var — the client sheet just renders what it's told, and it uses that flag
// to keep the two populations on separate tabs. Sorted by hours alone, staff
// held every one of the top rows: the highest teacher has 140.5h against a top
// student of 20h, which made this page read as a leaderboard of teachers.
//
// displayLabel is the name cased the way the public board cases it, so
// "timothy trotto" here and "Timothy T." there are visibly the same man.
//
// Password reset moved to /admin/students/[email] — scoped to one student
// instead of a free-text email field with no directory behind it.
export default async function AdminHoursPage() {
  // One cached call for what used to be a roster read plus a full hours read
  // on every visit. The roster comes back already stripped of super-admins,
  // and `hours` arrives as entry tuples because the cache can't round-trip a
  // Map — see src/lib/data/admin-cache.ts.
  const [{ roster, hours }, slipEmails] = await Promise.all([getCachedRosterHours(), db.listSlipEmails()]);
  const slips = new Set(slipEmails);
  const hoursByEmail = new Map(hours);
  const students = roster.map(({ email, name, gradeLevel }) => {
    const { entries, total } = hoursByEmail.get(email) ?? { entries: [], total: 0 };
    return {
      email,
      name,
      displayLabel: properName(name),
      gradeLevel,
      isStudent: isStudentEmail(email),
      slipOnFile: slips.has(email.toLowerCase()),
      entries,
      // Three seeded rows carry ten-decimal hours; the badge rendered them
      // raw. Cents, not tenths — district hours come in quarters.
      total: Math.round(total * 100) / 100,
    };
  });
  return (
    <div className="flex flex-col gap-6">
      <HoursSheet students={students} />
    </div>
  );
}
