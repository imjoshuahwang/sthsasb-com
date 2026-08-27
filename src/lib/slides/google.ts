// Minimal Slides + Drive REST client. Same approach as sheetexport/google.ts:
// a service-account token (src/lib/google/token.ts) and plain fetch(), no
// googleapis package.
//
// Env:
//   GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY — required (shared with
//     the Sheets export).
//   SLIDES_TEMPLATE_ID  — optional. Mr. Pham's standardized STHS ASB deck.
//     When set, each day's deck is a COPY of it, so his master/theme/logo
//     carry over. When unset, a plain presentation is created instead.
//   SLIDES_FOLDER_ID    — optional Drive folder to drop the copy into.
//   SLIDES_SHARE_WITH   — optional comma-separated emails granted writer on
//     the new deck. Without this the file is owned by the service account and
//     nobody can open it — see docs/daily-slides.md.

import { googleAccessToken } from "@/lib/google/token";

const SCOPE = [
  "https://www.googleapis.com/auth/presentations",
  "https://www.googleapis.com/auth/drive",
].join(" ");

const SLIDES_API = "https://slides.googleapis.com/v1/presentations";
const DRIVE_API = "https://www.googleapis.com/drive/v3/files";

async function call(url: string, init: RequestInit = {}): Promise<unknown> {
  const token = await googleAccessToken(SCOPE);
  const res = await fetch(url, {
    ...init,
    headers: { ...init.headers, authorization: `Bearer ${token}`, "content-type": "application/json" },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`slides: ${res.status} on ${url.replace(/\?.*$/, "")}: ${body.slice(0, 400)}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

export function presentationUrl(id: string): string {
  return `https://docs.google.com/presentation/d/${id}/edit`;
}

/** Copies the template deck. Returns the new presentation id. */
export async function copyTemplate(templateId: string, name: string, folderId?: string): Promise<string> {
  const body: Record<string, unknown> = { name };
  if (folderId) body.parents = [folderId];
  const data = (await call(`${DRIVE_API}/${templateId}/copy?supportsAllDrives=true`, {
    method: "POST",
    body: JSON.stringify(body),
  })) as { id: string };
  return data.id;
}

/** Creates an empty presentation — the no-template path. */
export async function createPresentation(title: string): Promise<string> {
  const data = (await call(SLIDES_API, {
    method: "POST",
    body: JSON.stringify({ title }),
  })) as { presentationId: string };
  return data.presentationId;
}

export async function batchUpdate(presentationId: string, requests: unknown[]): Promise<void> {
  if (requests.length === 0) return;
  await call(`${SLIDES_API}/${presentationId}:batchUpdate`, {
    method: "POST",
    body: JSON.stringify({ requests }),
  });
}

export async function slideCount(presentationId: string): Promise<number> {
  const data = (await call(`${SLIDES_API}/${presentationId}?fields=slides.objectId`)) as {
    slides?: unknown[];
  };
  return (data.slides ?? []).length;
}

/**
 * Grants writer to each email. Best-effort per address: one bad address (a
 * typo, an account outside the domain) must not lose the whole deck, so a
 * failure is reported as a warning instead of thrown.
 */
export async function shareWith(fileId: string, emails: string[]): Promise<string[]> {
  const warnings: string[] = [];
  for (const email of emails) {
    try {
      await call(
        `${DRIVE_API}/${fileId}/permissions?sendNotificationEmail=false&supportsAllDrives=true`,
        {
          method: "POST",
          body: JSON.stringify({ role: "writer", type: "user", emailAddress: email }),
        },
      );
    } catch (err) {
      warnings.push(`Couldn't share with ${email}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return warnings;
}
