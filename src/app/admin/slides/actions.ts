"use server";

import { getSession } from "@/lib/auth";
import { buildTodaysDeck, type DeckResult } from "@/lib/slides/generate";

/** One click on the dashboard: build today's deck, hand back the link. */
export async function buildTodaysDeckAction(): Promise<DeckResult> {
  const session = await getSession();
  if (!session?.isStaff) {
    return { ok: false, warnings: [], error: "Not signed in as ASB staff." };
  }
  return buildTodaysDeck();
}
