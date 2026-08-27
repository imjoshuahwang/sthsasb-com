// POST /api/export — runs the full nightly-mirror export into Mr. Pham's
// Google Sheet (see src/lib/sheetexport/export.ts). Auth: EITHER a signed-in
// admin session OR header `x-export-secret` matching env
// EXPORT_CRON_SECRET (for Vercel Cron, which has no browser session to
// send). If EXPORT_CRON_SECRET is unset, the secret path is disabled
// outright — this never falls through to allow-all. Mirrors the pattern in
// the shared-secret header pattern.
//
// GET /api/export — { lastRun: ExportResult | null }, kept in a
// module-level variable. Resets on cold start / redeploy; fine for v1 since
// Vercel Cron's own invocation log is the durable record. Same auth as POST.
//
// A write failure is never silent: runFullExport() reports per-tab
// ok/error, POST always returns that detail in the body (200 if every tab
// wrote, 207 if some did, 500 only if the export function itself threw).

import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { runFullExport, type ExportResult } from "@/lib/sheetexport/export";

let lastRun: ExportResult | null = null;

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

type AuthResult = { ok: true } | { ok: false; status: number; error: string };

async function checkAuth(req: NextRequest): Promise<AuthResult> {
  const session = await getSession();
  if (session?.isAdmin) return { ok: true };

  const secret = process.env.EXPORT_CRON_SECRET;
  if (!secret) {
    // No cron secret configured: only an admin session can trigger this.
    // Never fall through to allow-all just because the env var is missing.
    return session
      ? { ok: false, status: 403, error: "admin session required" }
      : { ok: false, status: 503, error: "export not configured: no admin session and EXPORT_CRON_SECRET unset" };
  }

  const provided = req.headers.get("x-export-secret") ?? "";
  if (provided && safeEqual(provided, secret)) return { ok: true };
  return { ok: false, status: 401, error: "unauthorized" };
}

export async function POST(req: NextRequest) {
  const auth = await checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  try {
    const result = await runFullExport();
    lastRun = result;
    return NextResponse.json(result, { status: result.ok ? 200 : 207 });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const result: ExportResult = {
      ok: false,
      startedAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
      tabs: [],
    };
    lastRun = result;
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const auth = await checkAuth(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  return NextResponse.json({ lastRun });
}
