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

// Generous but bounded caps so a malformed/huge paste can't hang the server.
// A real roster export is a few hundred rows; a few thousand rows / a few MB
// covers any realistic school roster with headroom to spare.
const MAX_CSV_BYTES = 5 * 1024 * 1024; // 5 MB
const MAX_CSV_ROWS = 5000; // data rows, not counting the header

/**
 * RFC 4180-ish CSV parser (hand-written, no dependency):
 *  - fields may be quoted with `"..."`
 *  - a doubled quote `""` inside a quoted field is a literal `"`
 *  - commas and newlines (CRLF or LF) inside quoted fields are literal
 *  - unquoted fields are trimmed of surrounding whitespace
 *
 * Returns one array of cells per row. Trailing blank line (from a final
 * newline in the file) is dropped by the caller before this ever sees it —
 * this function only cares about characters, not pre-split lines.
 */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let i = 0;
  const len = text.length;

  const pushField = () => {
    row.push(field);
    field = "";
  };
  const pushRow = () => {
    pushField();
    rows.push(row);
    row = [];
  };

  while (i < len) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += ch;
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (ch === ",") {
      pushField();
      i += 1;
      continue;
    }
    if (ch === "\r") {
      // Swallow the \r; the following \n (if any) ends the row. A lone \r
      // (old Mac style) also ends the row.
      if (text[i + 1] === "\n") i += 1;
      pushRow();
      i += 1;
      continue;
    }
    if (ch === "\n") {
      pushRow();
      i += 1;
      continue;
    }
    field += ch;
    i += 1;
  }

  // Final field/row, if the text didn't end on a newline.
  if (field.length > 0 || row.length > 0) {
    pushRow();
  }

  // Drop fully-empty trailing rows (e.g. a lone blank line at EOF) and
  // fully-empty rows anywhere (a blank line in the middle of the file).
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ""));
}

/** Strip a leading UTF-8 byte-order-mark, if present. */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * Reads `email,grade` (plus an optional `name` column) and calls
 * db.setStudentGrade for each row. Bad rows (missing email, unrecognized
 * grade, duplicate email) are skipped and reported rather than thrown — one
 * bad row in a multi-hundred-row roster shouldn't kill the whole import.
 */
export async function importGradesFromCsv(csvText: string, actor: string): Promise<GradesImportResult> {
  const byteLength = Buffer.byteLength(csvText, "utf8");
  if (byteLength > MAX_CSV_BYTES) {
    throw new Error(
      `CSV is too large (${(byteLength / (1024 * 1024)).toFixed(1)} MB; limit is ${MAX_CSV_BYTES / (1024 * 1024)} MB).`,
    );
  }

  const cleaned = stripBom(csvText);
  const rows = parseCsv(cleaned).map((r) => r.map((cell) => cell.trim()));
  const result: GradesImportResult = { updated: 0, skipped: [] };
  if (rows.length === 0) return result;

  if (rows.length - 1 > MAX_CSV_ROWS) {
    throw new Error(`CSV has too many rows (${rows.length - 1}; limit is ${MAX_CSV_ROWS}).`);
  }

  const header = rows[0].map((h) => h.toLowerCase());
  const emailIdx = header.findIndex((h) => EMAIL_HEADERS.has(h));
  const gradeIdx = header.findIndex((h) => GRADE_HEADERS.has(h));
  const nameIdx = header.findIndex((h) => NAME_HEADERS.has(h));
  if (emailIdx === -1 || gradeIdx === -1) {
    throw new Error(`CSV must have an email column and a grade column (got: ${header.join(", ") || "empty header"}).`);
  }

  const seenEmails = new Map<string, number>(); // email -> first line number seen

  for (let i = 1; i < rows.length; i++) {
    const lineNo = i + 1;
    const cells = rows[i];
    const email = cells[emailIdx]?.trim().toLowerCase();
    const gradeRaw = cells[gradeIdx]?.trim();

    if (!email || !email.includes("@")) {
      result.skipped.push({ line: lineNo, reason: "missing or invalid email" });
      continue;
    }

    const firstSeenLine = seenEmails.get(email);
    if (firstSeenLine !== undefined) {
      result.skipped.push({ line: lineNo, reason: `duplicate email "${email}" (first seen on line ${firstSeenLine})` });
      continue;
    }
    seenEmails.set(email, lineNo);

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
