// Thin, single-action route for the Open WebUI / OpenAPI tool-calling
// surface (see docs comment atop ../route.ts). No business logic lives
// here — validation and the db call both come from ../_lib/actions.ts,
// the same module the legacy /api/gatsby/manage discriminated-union
// endpoint uses, so the two surfaces cannot drift from each other.
import { NextRequest, NextResponse } from "next/server";
import { errorResponse, internalErrorResponse, requireGatsbyAuth } from "../../_lib/auth";
import { ActionError, createAnnouncement, createAnnouncementSchema } from "../_lib/actions";

export async function POST(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;
  const parsed = createAnnouncementSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, parsed.error.issues[0]?.message ?? "invalid request body");
  try {
    return NextResponse.json({ ok: true, ...(await createAnnouncement(parsed.data)) });
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.status, error.message);
    return internalErrorResponse("gatsby/manage/create-announcement", error);
  }
}
