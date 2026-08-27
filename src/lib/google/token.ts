// Service-account OAuth for every Google API this app touches (Sheets today,
// Slides + Drive as of the daily deck builder). A JWT is signed by hand with
// node:crypto and exchanged for an access token — no googleapis package,
// which is a very large dependency for "write some cells and some slides".
//
// Env required:
//   GOOGLE_SERVICE_ACCOUNT_EMAIL — the service account's client_email
//   GOOGLE_PRIVATE_KEY           — its private_key (PEM). Pasting this into a
//                                  .env file escapes the newlines as literal
//                                  "\n", so they're un-escaped here.

import { createSign } from "node:crypto";

const TOKEN_URL = "https://oauth2.googleapis.com/token";

export function base64url(input: Buffer | string): string {
  return (Buffer.isBuffer(input) ? input : Buffer.from(input))
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export function requiredEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`google: missing required env ${name}`);
  return v;
}

function privateKey(): string {
  return requiredEnv("GOOGLE_PRIVATE_KEY").replace(/\\n/g, "\n");
}

/** True when a service account is configured at all — lets callers degrade
 *  with a clear message instead of throwing deep inside a fetch. */
export function hasServiceAccount(): boolean {
  return !!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL && !!process.env.GOOGLE_PRIVATE_KEY;
}

// Tokens last ~1h. Cached per scope string, since a Sheets token can't be
// reused for Slides and vice versa.
const cache = new Map<string, { accessToken: string; expiresAt: number }>();

export async function googleAccessToken(scope: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const hit = cache.get(scope);
  if (hit && hit.expiresAt - 60 > now) return hit.accessToken;

  const header = { alg: "RS256", typ: "JWT" };
  const claims = {
    iss: requiredEnv("GOOGLE_SERVICE_ACCOUNT_EMAIL"),
    scope,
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
    throw new Error(`google: token exchange failed (${res.status}): ${body.slice(0, 500)}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cache.set(scope, { accessToken: json.access_token, expiresAt: now + json.expires_in });
  return json.access_token;
}
