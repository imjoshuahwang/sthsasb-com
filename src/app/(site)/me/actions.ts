"use server";

// Student-facing hours-request mutation. Mirrors the pattern in
// src/components/student/actions.ts: re-check the session server-side even
// though the caller already gates on it, revalidate every surface the
// request can appear on (the student's own page and the admin triage deck).

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/data";
import { publicActionError } from "@/lib/data/errors";
import { getSession } from "@/lib/auth";
import { hashCalendarToken, newCalendarToken } from "@/lib/calendar-feed/token";

const requestSchema = z.object({
  hours: z.number().positive("Enter hours greater than zero.").max(200, "That's a lot of hours — check the number."),
  justification: z.string().trim().min(1, "Tell us what the hours were for.").max(1000, "Keep the justification under 1000 characters."),
  voucherNote: z.string().trim().max(500).optional(),
});

export type RequestHoursResult = { ok: true } | { ok: false; error: string };

export async function requestHoursAction(input: {
  hours: number;
  justification: string;
  voucherNote?: string;
}): Promise<RequestHoursResult> {
  try {
    const session = await getSession();
    if (!session) return { ok: false, error: "You're not signed in." };
    const parsed = requestSchema.parse(input);
    await db.createHoursRequest({
      studentEmail: session.email,
      studentName: session.name,
      hours: parsed.hours,
      justification: parsed.justification,
      voucherNote: parsed.voucherNote || null,
    });
    revalidatePath("/me");
    revalidatePath("/admin/triage");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Couldn't submit that request.") };
  }
}

export type IssueCalendarFeedResult = { ok: true; url: string } | { ok: false; error: string };

/** Issues the signed-in student's calendar feed link, revoking any earlier one.
 *  Takes no input on purpose: the roster row acted on is always the session's own.
 *  Only the hash is stored; the full URL is returned here once and never re-derivable. */
export async function issueCalendarFeedAction(): Promise<IssueCalendarFeedResult> {
  try {
    const session = await getSession();
    if (!session) return { ok: false, error: "You're not signed in." };
    const token = newCalendarToken();
    await db.issueCalendarToken({ email: session.email, tokenHash: hashCalendarToken(token), actor: session.email });
    revalidatePath("/me");
    return { ok: true, url: `${await siteOrigin()}/api/calendar/${token}.ics` };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Couldn't make your calendar link.") };
  }
}

async function siteOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

export async function dismissRecapAction(): Promise<RequestHoursResult> {
  try {
    const session = await getSession();
    if (!session) return { ok: false, error: "You're not signed in." };
    await db.markSeen(session.email, { dismiss: true });
    revalidatePath("/me");
    return { ok: true };
  } catch (e) {
    return { ok: false, error: publicActionError(e, "Couldn't dismiss that.") };
  }
}
