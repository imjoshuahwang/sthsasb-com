/** Collapses a bulk-hours selection to one row per student. The same email
 *  arriving twice (case or whitespace variants, a replayed request) would
 *  otherwise award the hours twice. Blank emails are dropped. */
export function dedupeBulkStudents(
  students: { email: string; name: string }[],
): { email: string; name: string }[] {
  const seen = new Set<string>();
  const out: { email: string; name: string }[] = [];
  for (const student of students) {
    const email = student.email.trim().toLowerCase();
    if (!email || seen.has(email)) continue;
    seen.add(email);
    out.push({ email, name: student.name });
  }
  return out;
}
