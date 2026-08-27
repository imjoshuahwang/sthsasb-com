// Minimal Google Sheets REST client — zero new dependencies. Plain fetch()
// drives the Sheets v4 REST API; no googleapis package, which is a large
// dependency for "write some cells". The service-account token comes from
// src/lib/google/token.ts, shared with the Slides deck builder.
//
// Env required:
//   GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY — see google/token.ts
//   SHEET_ID — the spreadsheet id (the long token in the sheet's URL,
//              between /d/ and /edit)
//
// The target spreadsheet must be shared with the service account's email as
// Editor, or every call below fails with a 403 — see docs/sheet-export.md.

import { googleAccessToken, requiredEnv } from "@/lib/google/token";

const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

export function sheetId(): string {
  return requiredEnv("SHEET_ID");
}

async function sheetsFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const token = await googleAccessToken(SCOPE);
  const res = await fetch(`${SHEETS_API}/${sheetId()}${path}`, {
    ...init,
    headers: {
      ...init.headers,
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`sheetexport: Sheets API ${res.status} on ${path}: ${body.slice(0, 500)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function listTabTitles(): Promise<string[]> {
  const meta = (await sheetsFetch("?fields=sheets.properties.title")) as {
    sheets?: { properties: { title: string } }[];
  };
  return (meta?.sheets ?? []).map((s) => s.properties.title);
}

/**
 * Makes sure every tab in `titles` exists, creating any that are missing.
 * Google's batchUpdate is atomic — a single addSheet request for a name
 * that already exists fails the *whole* batch — so tabs are created one
 * addSheet call at a time and an "already exists" error on any one of them
 * is swallowed (that's the expected steady state after the first run).
 * Any other error propagates.
 */
export async function ensureTabs(titles: string[]): Promise<void> {
  const existing = new Set(await listTabTitles());
  for (const title of titles) {
    if (existing.has(title)) continue;
    try {
      await sheetsFetch(":batchUpdate", {
        method: "POST",
        body: JSON.stringify({ requests: [{ addSheet: { properties: { title } } }] }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!/already exists/i.test(message)) throw err;
    }
  }
}

function a1SheetName(title: string): string {
  // Single-quote the sheet name for A1 notation; escape embedded quotes by
  // doubling them, per Sheets' own quoting rule.
  return `'${title.replace(/'/g, "''")}'`;
}

/**
 * Overwrites a tab's entire contents: clears everything, then writes
 * `rows` starting at A1 with valueInputOption RAW. RAW is mandatory — the
 * alternative, USER_ENTERED, runs rows through Sheets' input parser, which
 * silently reformats ISO timestamps and numeric-looking strings (locale
 * date reinterpretation, dropped leading zeros, "2/1" becoming a date,
 * etc). RAW stores exactly the strings this module sends.
 */
export async function overwriteTab(title: string, rows: string[][]): Promise<void> {
  const range = a1SheetName(title);
  await sheetsFetch(`/values/${encodeURIComponent(range)}:clear`, {
    method: "POST",
    body: "{}",
  });
  if (rows.length === 0) return;

  const dataRange = `${range}!A1`;
  await sheetsFetch(
    `/values/${encodeURIComponent(dataRange)}?valueInputOption=RAW`,
    {
      method: "PUT",
      body: JSON.stringify({ range: dataRange, majorDimension: "ROWS", values: rows }),
    },
  );
}
