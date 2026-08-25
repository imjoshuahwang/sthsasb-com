// Minimal Google Sheets REST client — zero new dependencies. A service
// account JWT is signed by hand (RS256 via node:crypto) and exchanged for
// an OAuth2 access token, then plain fetch() drives the Sheets v4 REST API.
// No googleapis package: that's a large dependency for "write some cells".
//
// Env required:
//   GOOGLE_SERVICE_ACCOUNT_EMAIL — the service account's client_email
//   GOOGLE_PRIVATE_KEY           — the service account's private_key (PEM).
//                                   When this is pasted into a .env file the
//                                   real newlines usually get escaped as
//                                   literal "\n" — this module un-escapes
//                                   them before handing the key to crypto.
//   SHEET_ID                     — the spreadsheet id (the long token in
//                                   the sheet's URL, between /d/ and /edit)
//
// The target spreadsheet must be shared with the service account's email as
// Editor, or every call below fails with a 403 — see docs/sheet-export.md.

import { createSign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_API = "https://sheets.googleapis.com/v4/spreadsheets";
const SCOPE = "https://www.googleapis.com/auth/spreadsheets";

function base64url(input: Buffer | string): string {
  return (Buffer.isBuffer(input) ? input : Buffer.from(input))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`sheetexport: missing required env ${name}`);
  return v;
}

function privateKey(): string {
  // .env files can't hold real newlines in a single-line value, so the key
  // is normally stored with \n escapes — turn those back into real breaks.
  return requiredEnv("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n");
}

function serviceAccountEmail(): string {
  return requiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL");
}

export function sheetId(): string {
  return requiredEnv("SHEET_ID");
}

// Access tokens are valid ~1h; cache in module scope so a single export run
// (or a warm serverless instance handling several requests) doesn't mint a
// fresh one per Sheets API call.
let cachedToken: { accessToken: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) {
    return cachedToken.accessToken;
  }

  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: serviceAccountEmail(),
    scope: SCOPE,
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  };
  const signingInput = `${base64url(JSON.stringify(header))}.${base64url(JSON.stringify(claims))}`;
  const signature = createSign("RSA-SHA256").update(signingInput).sign(privateKey());
  const assertion = `${signingInput}.${base64url(signature)}`;

  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`sheetexport: token exchange failed (${res.status}): ${body.slice(0, 500)}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = { accessToken: json.access_token, expiresAt: now + json.expires_in };
  return json.access_token;
}

async function sheetsFetch(path: string, init: RequestInit = {}): Promise<unknown> {
  const token = await getAccessToken();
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
