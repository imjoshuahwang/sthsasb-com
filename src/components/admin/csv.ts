// Client-side CSV export shared by every admin tab. No network round trip —
// builds a CSV string from the rows already loaded on the page and downloads
// it via an object URL.

import { SCHOOL_TIME_ZONE } from "@/lib/types/schedule";

export function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  // Formula injection guard: Excel/Sheets treat a cell whose first character
  // is =, +, -, or @ as a formula, so a student who registers with a name
  // like `=HYPERLINK(...)` can execute code in the advisor's spreadsheet the
  // moment he opens an exported CSV. Only string-typed values get the
  // leading-quote prefix — numeric fields (e.g. a negative hours
  // adjustment) legitimately start with `-` and must not be mangled into
  // text. A leading tab or carriage return is guarded too: spreadsheets skip
  // it and still evaluate the formula behind it.
  const FORMULA_LEADING_CHAR = /^[=+\-@\t\r]/;
  const esc = (v: unknown) => {
    const isString = typeof v === "string";
    let s = v === null || v === undefined ? "" : String(v);
    if (isString && FORMULA_LEADING_CHAR.test(s)) {
      s = `'${s}`;
    }
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => esc(row[h])).join(",")),
  ];
  return lines.join("\n");
}

// Excel guesses the legacy codepage without a BOM and mangles accented names.
export function withBom(csv: string): string {
  return `﻿${csv}`;
}

export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  const blob = new Blob([withBom(toCsv(rows))], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const stampFmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: SCHOOL_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
});

/** YYYY-MM-DD in school time; UTC is already tomorrow after 5 pm Pacific. */
export function todayStamp(now: Date = new Date()): string {
  return stampFmt.format(now);
}
