// Stub grades importer. Josh will eventually drop a signup.com CSV export
// with real grade-level data into .context/attachments/ — no such file
// exists yet, so this is deliberately small and reads an ASSUMED format:
//
//   name,email,grade
//   Alex Tran,atran12@students.esuhsd.org,12
//   Bailey Lee,blee34@students.esuhsd.org,11
//
// Columns may appear in any order and headers are matched case-insensitively
// against a few reasonable spellings (see the *_HEADERS sets below). If the
// real export turns out to have a different shape once it exists, only this
// file needs to change — callers just get a Promise<GradesImportResult> back.
//
// Not wired into any UI yet. Call importGradesFromCsv(text, actor) directly
// (e.g. from a one-off script or a future admin upload action) once a real
// CSV shows up.

import { db } from "@/lib/data";
import { toGradeLevel } from "@/lib/students";

export interface GradesImportResult {
  updated: number;
  skipped: { line: number; reason: string }[];
}

const EMAIL_HEADERS = new Set(["email", "e-mail", "student email", "student_email"]);
const GRADE_HEADERS = new Set(["grade", "grade level", "grade_level", "year", "class"]);
const NAME_HEADERS = new Set(["name", "student name", "student_name", "full name"]);

/** Minimal CSV split — good enough for a plain, unquoted-comma export like
 *  the assumed format above. A real signup.com file may need a proper CSV
 *  parser (embedded commas, quoted fields); revisit once one exists. */
function splitCsvLine(line: string): string[] {
  return line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
}

/**
 * Reads `email,grade` (plus an optional `name` column) and calls
 * db.setStudentGrade for each row. Bad rows (missing email, unrecognized
 * grade) are skipped and reported rather than thrown — one bad row in a
 * multi-hundred-row roster shouldn't kill the whole import.
 */
export async function importGradesFromCsv(csvText: string, actor: string): Promise<GradesImportResult> {
  const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  const result: GradesImportResult = { updated: 0, skipped: [] };
  if (lines.length === 0) return result;

  const header = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const emailIdx = header.findIndex((h) => EMAIL_HEADERS.has(h));
  const gradeIdx = header.findIndex((h) => GRADE_HEADERS.has(h));
  const nameIdx = header.findIndex((h) => NAME_HEADERS.has(h));
  if (emailIdx === -1 || gradeIdx === -1) {
    throw new Error(`CSV must have an email column and a grade column (got: ${header.join(", ") || "empty header"}).`);
  }

  for (let i = 1; i < lines.length; i++) {
    const lineNo = i + 1;
    const cells = splitCsvLine(lines[i]);
    const email = cells[emailIdx]?.trim().toLowerCase();
    const gradeRaw = cells[gradeIdx]?.trim();

    if (!email || !email.includes("@")) {
      result.skipped.push({ line: lineNo, reason: "missing or invalid email" });
      continue;
    }
    const gradeLevel = toGradeLevel(gradeRaw ? Number(gradeRaw) : null);
    if (!gradeLevel) {
      result.skipped.push({ line: lineNo, reason: `unrecognized grade "${gradeRaw ?? ""}"` });
      continue;
    }

    let name = nameIdx !== -1 ? cells[nameIdx]?.trim() : "";
    if (!name) {
      const account = await db.getAccount(email);
      name = account?.name ?? email;
    }

    await db.setStudentGrade({ email, name, gradeLevel, actor });
    result.updated += 1;
  }

  return result;
}
