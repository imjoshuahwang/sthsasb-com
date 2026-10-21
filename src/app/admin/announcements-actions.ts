"use server";

import { z } from "zod";
import { db } from "@/lib/data";
import { staffAction, type ActionResult } from "@/lib/actions";
import { revalidatePublicAnnouncements } from "@/lib/data/public-cache";
import type { Announcement } from "@/lib/types";
import { revalidateFor } from "./revalidate";

// Announcements — the text that lands on the daily slide deck

export async function createAnnouncementAction(
  body: string,
  activeUntil?: string | null,
  kind: Announcement["kind"] = "info",
): Promise<ActionResult> {
  return staffAction("Couldn't post that.", async (session) => {
    const text = z.string().trim().min(1, "Nothing to post.").max(280).parse(body);
    const parsedKind = z.enum(["info", "event", "urgent"]).parse(kind);
    await db.createAnnouncement({
      body: text, activeUntil: activeUntil || null, createdBy: session.email, kind: parsedKind,
    });
    revalidateFor("admin");
    revalidatePublicAnnouncements();
  });
}

export async function deleteAnnouncementAction(id: string): Promise<ActionResult> {
  return staffAction("Couldn't remove that.", async (session) => {
    await db.deleteAnnouncement(id, session.email);
    revalidateFor("admin");
    revalidatePublicAnnouncements();
  });
}
