"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import type { ActionResult } from "@/app/admin/actions";

async function requireAdmin() {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error("Not signed in as an admin.");
  return session;
}

function revalidateRosterPaths() {
  revalidatePath("/admin/signups");
  revalidatePath("/admin/hours");
  revalidatePath("/admin/audit");
}

export async function setAttendanceAction(
  signupId: string,
  attended: boolean,
  opportunityId: string,
): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    // Data-layer gap: db.setAttendance() has no waitlist guard of its own,
    // so we re-resolve the roster here to confirm this row is actually
    // confirmed before awarding (or un-awarding) hours.
    const roster = await db.listSignups(opportunityId);
    const target = roster.find((s) => s.id === signupId);
    if (!target) {
      return { ok: false, error: "That signup couldn't be found — try refreshing." };
    }
    if (target.slot === "waitlist") {
      return {
        ok: false,
        error: "This student is waitlisted, not confirmed — hours can't be awarded until they're confirmed or added as a walk-in.",
      };
    }
    await db.setAttendance({ signupId, attended, actor: session.email });
    revalidateRosterPaths();
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to update attendance." };
  }
}

export async function markAllAttendedAction(
  opportunityId: string,
): Promise<ActionResult<{ markedCount: number; hoursAwarded: number }>> {
  try {
    const session = await requireAdmin();
    const [roster, opportunity] = await Promise.all([
      db.listSignups(opportunityId),
      db.getOpportunity(opportunityId),
    ]);
    const confirmed = roster.filter((s) => s.slot === "confirmed");
    // Only touch rows that aren't already attended — this makes the button
    // idempotent (safe to click twice) and keeps the toast honest about what
    // actually changed just now.
    const toMark = confirmed.filter((s) => s.attended !== true);
    for (const s of toMark) {
      await db.setAttendance({ signupId: s.id, attended: true, actor: session.email });
    }
    revalidateRosterPaths();
    return {
      ok: true,
      data: { markedCount: toMark.length, hoursAwarded: toMark.length * (opportunity?.hoursValue ?? 0) },
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to mark attendance." };
  }
}

export async function addWalkInAction(
  opportunityId: string,
  studentName: string,
  studentEmail: string,
): Promise<ActionResult<{ signupId: string; slot: "confirmed" | "waitlist"; capacityRaised: boolean }>> {
  try {
    const session = await requireAdmin();
    const name = studentName.trim();
    const email = studentEmail.trim().toLowerCase();
    if (!name) return { ok: false, error: "Enter the student's name." };
    if (!/^\S+@\S+\.\S+$/.test(email)) return { ok: false, error: "Enter a valid email address." };

    const opportunity = await db.getOpportunity(opportunityId);
    if (!opportunity) return { ok: false, error: "That event couldn't be found — try refreshing." };

    // A walk-in physically showed up, so they should land on the confirmed
    // roster (not the waitlist) and be markable right away. Confirmed/
    // waitlist is derived purely from capacity vs. signup order (frozen data
    // layer, can't change that), so if the event is already full we bump
    // capacity by one to make room for them.
    let capacityRaised = false;
    if (opportunity.confirmedCount >= opportunity.capacity) {
      await db.updateOpportunity(opportunityId, { capacity: opportunity.confirmedCount + 1 }, session.email);
      capacityRaised = true;
    }

    const signup = await db.signUp({ opportunityId, studentEmail: email, studentName: name });
    revalidatePath("/admin/signups");
    return { ok: true, data: { signupId: signup.id, slot: signup.slot, capacityRaised } };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to add student." };
  }
}

export async function removeSignupAction(
  signupId: string,
  reason: string,
): Promise<ActionResult> {
  try {
    const session = await requireAdmin();
    await db.cancelSignup({ signupId, actor: session.email, asAdmin: true, reason });
    revalidatePath("/admin/signups");
    revalidatePath("/admin/audit");
    return { ok: true, data: undefined };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Failed to remove signup." };
  }
}
