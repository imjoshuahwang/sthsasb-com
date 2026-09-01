"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { revalidatePublicLeaderboard, revalidatePublicOpportunities } from "@/lib/data/public-cache";
import { revalidateAdminReads } from "@/lib/data/admin-cache";
import type { Announcement, Opportunity, OpportunityStatus, TriageCard } from "@/lib/types";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/** Every admin surface reads the same rows, so they all refresh together. */
function revalidateAdmin() {
  for (const path of ["/", "/admin", "/admin/opportunities", "/admin/triage", "/admin/signups", "/admin/hours", "/admin/clubs", "/admin/audit"]) {
    revalidatePath(path);
  }
  // Same sweep at the tag level — the cached admin reads in
  // src/lib/data/admin-cache.ts are not covered by revalidatePath.
  revalidateAdminReads();
}

/** ZodError.message is the raw JSON issues array, not a sentence — surfacing
 *  it directly dumps that JSON onto the page instead of a toast. */
function actionErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? fallback;
  if (e instanceof Error) return e.message;
  return fallback;
}

/** Day-to-day ASB work: staff and admins alike. Super-admin-only actions
 *  (password resets, role management) check session.isAdmin themselves. */
async function requireStaff() {
  const session = await getSession();
  if (!session?.isStaff) throw new Error("Not signed in as ASB staff.");
  return session;
}

const patchSchema = z.object({
  title: z.string().min(1).optional(),
  location: z.string().min(1).optional(),
  category: z.string().optional(),
  // min(1), matching createSchema — an edit used to be able to drop a live
  // event to zero capacity, silently waitlisting everyone already signed up.
  capacity: z.number().int().min(1, "Capacity must be at least 1.").optional(),
  hoursValue: z.number().min(0).optional(),
  status: z.enum(["draft", "scheduled", "open", "closed", "archived"]).optional(),
  color: z.string().min(1).optional(),
});

export async function updateOpportunityAction(
  id: string,
  patch: Partial<Pick<Opportunity, "title" | "location" | "category" | "capacity" | "hoursValue" | "status" | "color">>,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireStaff();
    const parsed = patchSchema.parse(patch);
    const updated = await db.updateOpportunity(id, parsed, session.email);
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: updated };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Failed to update opportunity.") };
  }
}

const createSchema = z.object({
  title: z.string().min(1, "Title is required."),
  description: z.string().default(""),
  location: z.string().min(1, "Location is required."),
  category: z.string().default(""),
  startsAt: z.string().min(1, "Start date/time is required."),
  endsAt: z.string().min(1, "End date/time is required."),
  capacity: z.number().int().min(1, "Capacity must be at least 1."),
  hoursValue: z.number().min(0, "Hours value can't be negative."),
  color: z.string().min(1),
  status: z.enum(["draft", "scheduled", "open"]),
  publishAt: z.string().nullable().optional(),
});

export async function createOpportunityAction(
  input: z.infer<typeof createSchema>,
): Promise<ActionResult<Opportunity>> {
  try {
    const session = await requireStaff();
    const parsed = createSchema.parse(input);
    const startsAtIso = new Date(parsed.startsAt).toISOString();
    const endsAtIso = new Date(parsed.endsAt).toISOString();
    if (new Date(endsAtIso) <= new Date(startsAtIso)) {
      return { ok: false, error: "End time must be after the start time." };
    }
    const created = await db.createOpportunity({
      title: parsed.title,
      description: parsed.description,
      location: parsed.location,
      category: parsed.category,
      startsAt: startsAtIso,
      endsAt: endsAtIso,
      capacity: parsed.capacity,
      hoursValue: parsed.hoursValue,
      color: parsed.color,
      status: parsed.status as OpportunityStatus,
      publishAt: parsed.status === "scheduled" && parsed.publishAt
        ? new Date(parsed.publishAt).toISOString()
        : null,
      imageUrl: null,
      createdBy: session.email,
    });
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: created };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Failed to create opportunity.") };
  }
}

export async function deleteOpportunityAction(id: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await db.deleteOpportunity(id, session.email);
    revalidateAdmin();
    revalidatePublicOpportunities();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Failed to delete opportunity.") };
  }
}

// ---------------------------------------------------------------------------
// Triage deck
// ---------------------------------------------------------------------------

const triageSchema = z.object({
  cardId: z.string().min(1),
  decision: z.enum(["yes", "no", "remind_later"]),
});

/** One card, one answer. Returns the next deck so the client never refetches. */
export async function resolveTriageCardAction(
  input: z.infer<typeof triageSchema>,
): Promise<ActionResult<{ message: string; cards: TriageCard[] }>> {
  try {
    const session = await requireStaff();
    const { cardId, decision } = triageSchema.parse(input);
    const result = await db.resolveTriageCard({ cardId, decision, actor: session.email });
    if (!result.ok) return { ok: false, error: result.message };
    revalidateAdmin();
    revalidatePublicLeaderboard();
    return { ok: true, data: { message: result.message, cards: await db.listTriageCards() } };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't record that decision.") };
  }
}

// ---------------------------------------------------------------------------
// Announcements — the text that lands on the daily slide deck
// ---------------------------------------------------------------------------

export async function createAnnouncementAction(
  body: string,
  activeUntil?: string | null,
  kind: Announcement["kind"] = "info",
): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const text = z.string().trim().min(1, "Nothing to post.").max(280).parse(body);
    const parsedKind = z.enum(["info", "event", "urgent"]).parse(kind);
    await db.createAnnouncement({
      body: text, activeUntil: activeUntil || null, createdBy: session.email, kind: parsedKind,
    });
    revalidateAdmin();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't post that.") };
  }
}

export async function deleteAnnouncementAction(id: string): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    await db.deleteAnnouncement(id, session.email);
    revalidateAdmin();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't remove that.") };
  }
}

const gradeSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1),
  gradeLevel: z.union([z.literal(9), z.literal(10), z.literal(11), z.literal(12), z.null()]),
});

export async function setStudentGradeAction(
  input: z.infer<typeof gradeSchema>,
): Promise<ActionResult> {
  try {
    const session = await requireStaff();
    const parsed = gradeSchema.parse(input);
    await db.setStudentGrade({ ...parsed, actor: session.email });
    revalidateAdmin();
    revalidatePath("/leaderboard");
    revalidatePublicLeaderboard();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, "Couldn't set that grade.") };
  }
}
