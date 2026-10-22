/**
 * Generic roster CSV parsing and column mapping. Pure TS, no deps, no vendor
 * format: the source student system is unknown, so the advisor maps columns.
 */

export type RosterImportRow = {
  email: string;
  studentId: string;
  firstName: string;
  lastName: string;
  preferredName?: string;
  gradeLevel: number;
};

export type RosterField = "email" | "studentId" | "firstName" | "lastName" | "fullName" | "preferredName" | "gradeLevel";

export const ROSTER_FIELDS: readonly RosterField[] = [
  "email",
  "studentId",
  "firstName",
  "lastName",
  "fullName",
  "preferredName",
  "gradeLevel",
];

/** Field -> zero-based column index. Absent = unmapped. */
export type RosterMapping = Partial<Record<RosterField, number>>;

export type ParsedCsv = {
  headers: string[];
  rows: string[][];
  /** 1-based file line where each data row starts (header is line 1). */
  lines: number[];
};

export type BadRow = { row: number; reason: string };

export function parseCsv(input: string): ParsedCsv {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const all: { cells: string[]; line: number }[] = [];
  let cells: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;

  const endRow = () => {
    cells.push(field);
    field = "";
    // A row that is a single empty cell is a blank line.
    if (!(cells.length === 1 && cells[0].trim() === "")) all.push({ cells, line: rowLine });
    cells = [];
  };

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (c === "\n") line++;
        field += c;
      }
    } else if (c === '"' && field === "") {
      inQuotes = true;
    } else if (c === ",") {
      cells.push(field);
      field = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRow();
      line++;
      rowLine = line;
    } else {
      field += c;
    }
  }
  if (field !== "" || cells.length > 0) endRow();

  if (all.length === 0) return { headers: [], rows: [], lines: [] };
  const [head, ...rest] = all;
  return { headers: head.cells.map((h) => h.trim()), rows: rest.map((r) => r.cells), lines: rest.map((r) => r.line) };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const SYNONYMS: Record<RosterField, string[]> = {
  email: ["email", "emailaddress", "email1", "studentemail", "schoolemail", "mail"],
  studentId: ["studentid", "id", "permid", "permanentid", "studentnumber", "idnumber", "sid", "studentno"],
  firstName: ["firstname", "first", "givenname", "fname", "legalfirstname"],
  lastName: ["lastname", "last", "surname", "familyname", "lname", "legallastname"],
  fullName: ["name", "fullname", "studentname"],
  preferredName: ["preferredname", "preferred", "nickname", "preferredfirstname"],
  gradeLevel: ["grade", "gradelevel", "gr", "gradelvl", "currentgrade"],
};

/** Stable key for remembering a mapping per header set (order-insensitive). */
export function mappingKey(headers: string[]): string {
  return [...headers.map(norm)].sort().join("|");
}

export function guessMapping(headers: string[]): RosterMapping {
  const mapping: RosterMapping = {};
  const used = new Set<number>();
  const normed = headers.map(norm);
  for (const field of ROSTER_FIELDS) {
    for (const syn of SYNONYMS[field]) {
      const idx = normed.findIndex((h, i) => h === syn && !used.has(i));
      if (idx !== -1) {
        mapping[field] = idx;
        used.add(idx);
        break;
      }
    }
  }
  return mapping;
}

/** Required fields not satisfied by the mapping ("name" = fullName or first+last). */
export function missingFields(mapping: RosterMapping): string[] {
  const miss: string[] = [];
  if (mapping.email === undefined) miss.push("email");
  if (mapping.studentId === undefined) miss.push("studentId");
  if (mapping.gradeLevel === undefined) miss.push("gradeLevel");
  const hasName = mapping.fullName !== undefined || (mapping.firstName !== undefined && mapping.lastName !== undefined);
  if (!hasName) miss.push("name");
  return miss;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeStudentId(raw: string): string {
  let s = raw.trim().replace(/^'+/, "").replace(/\s+/g, "");
  s = s.replace(/^(\d+)\.0+$/, "$1");
  return s;
}

function parseGrade(raw: string): number | null {
  const m = /^\D*(\d{1,2})\D*$/.exec(raw);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 9 && n <= 12 ? n : null;
}

function splitFullName(raw: string): { firstName: string; lastName: string } | null {
  const s = raw.trim().replace(/\s+/g, " ");
  if (s.includes(",")) {
    const [last, ...first] = s.split(",");
    const f = first.join(",").trim();
    const l = last.trim();
    return f && l ? { firstName: f, lastName: l } : null;
  }
  const parts = s.split(" ");
  if (parts.length < 2) return null;
  return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1] };
}

export function applyMapping(
  parsed: ParsedCsv,
  mapping: RosterMapping,
): { rows: RosterImportRow[]; bad: BadRow[] } {
  const rows: RosterImportRow[] = [];
  const bad: BadRow[] = [];
  const missing = missingFields(mapping);
  if (missing.length > 0) {
    parsed.rows.forEach((_, i) =>
      bad.push({ row: parsed.lines[i], reason: `Column not mapped: ${missing.join(", ")}` }),
    );
    return { rows, bad };
  }

  const cell = (r: string[], f: RosterField) => {
    const idx = mapping[f];
    return idx === undefined ? "" : (r[idx] ?? "").trim();
  };
  const emails = new Map<string, number>();
  const ids = new Map<string, number>();

  parsed.rows.forEach((r, i) => {
    const row = parsed.lines[i];
    const fail = (reason: string) => bad.push({ row, reason });

    const email = cell(r, "email").toLowerCase();
    if (!EMAIL_RE.test(email)) return fail(`Invalid email "${email}"`);

    const studentId = normalizeStudentId(cell(r, "studentId"));
    if (!/^\d{5,9}$/.test(studentId)) return fail(`Invalid student ID "${cell(r, "studentId")}" (need 5-9 digits)`);

    const gradeLevel = parseGrade(cell(r, "gradeLevel"));
    if (gradeLevel === null) return fail(`Invalid grade "${cell(r, "gradeLevel")}" (need 9-12)`);

    let firstName = cell(r, "firstName");
    let lastName = cell(r, "lastName");
    if (mapping.firstName === undefined || mapping.lastName === undefined) {
      const split = splitFullName(cell(r, "fullName"));
      if (!split) return fail(`Cannot read name "${cell(r, "fullName")}"`);
      ({ firstName, lastName } = split);
    }
    if (!firstName || !lastName) return fail("Missing first or last name");

    const dupEmail = emails.get(email);
    if (dupEmail !== undefined) return fail(`Duplicate email (first on line ${dupEmail})`);
    const dupId = ids.get(studentId);
    if (dupId !== undefined) return fail(`Duplicate student ID (first on line ${dupId})`);
    emails.set(email, row);
    ids.set(studentId, row);

    const out: RosterImportRow = { email, studentId, firstName, lastName, gradeLevel };
    const preferred = cell(r, "preferredName");
    if (preferred) out.preferredName = preferred;
    rows.push(out);
  });
  return { rows, bad };
}
