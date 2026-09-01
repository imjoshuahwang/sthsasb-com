// Legacy single-endpoint surface: kept for the external "Gatsby" bot / vault
// integration documented in docs/gatsby-integration.md, which POSTs a JSON
// body shaped `{ action, ...fields }`. Every schema and every db-touching
// handler below lives in ./_lib/actions.ts and is shared byte-for-byte with
// the 16 narrow per-action routes added alongside this file for the Open
// WebUI / OpenAPI tool-calling surface — this file only re-composes them
// into one discriminated union so neither surface can drift from the other.
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/data";
import { schoolContext } from "@/lib/gatsby/school-context";
import { errorResponse, requireGatsbyAuth } from "../_lib/auth";
import {
  ActionError,
  adjustHours, adjustHoursSchema,
  assignTask, assignTaskSchema,
  cancelSignup, cancelSignupSchema,
  copyEvent, copyEventSchema,
  createAnnouncement, createAnnouncementSchema,
  createEvent, createEventSchema,
  createEventPlan, createEventPlanSchema,
  deleteAnnouncement, deleteAnnouncementSchema,
  deleteOpportunity, deleteOpportunitySchema,
  filePaperwork, filePaperworkSchema,
  logHours, logHoursSchema,
  moveTask, moveTaskSchema,
  movePaperwork, movePaperworkSchema,
  resolveTriageCard, resolveTriageCardSchema,
  sendMessage, sendMessageSchema,
  setAttendance, setAttendanceSchema,
  setStudentProfile, setStudentProfileSchema,
  updateOpportunity, updateOpportunitySchema,
  updateSeries, updateSeriesSchema,
} from "./_lib/actions";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create_event") }).merge(createEventSchema),
  z.object({ action: z.literal("log_hours") }).merge(logHoursSchema),
  z.object({ action: z.literal("adjust_hours") }).merge(adjustHoursSchema),
  z.object({ action: z.literal("assign_task") }).merge(assignTaskSchema),
  z.object({ action: z.literal("move_task") }).merge(moveTaskSchema),
  z.object({ action: z.literal("send_message") }).merge(sendMessageSchema),
  z.object({ action: z.literal("file_paperwork") }).merge(filePaperworkSchema),
  z.object({ action: z.literal("move_paperwork") }).merge(movePaperworkSchema),
  z.object({ action: z.literal("update_opportunity") }).merge(updateOpportunitySchema),
  z.object({ action: z.literal("delete_opportunity") }).merge(deleteOpportunitySchema),
  z.object({ action: z.literal("cancel_signup") }).merge(cancelSignupSchema),
  z.object({ action: z.literal("set_attendance") }).merge(setAttendanceSchema),
  z.object({ action: z.literal("set_student_profile") }).merge(setStudentProfileSchema),
  z.object({ action: z.literal("resolve_triage_card") }).merge(resolveTriageCardSchema),
  z.object({ action: z.literal("create_announcement") }).merge(createAnnouncementSchema),
  z.object({ action: z.literal("delete_announcement") }).merge(deleteAnnouncementSchema),
  // Additive: the parent-event / recurrence actions. Every literal above keeps
  // its exact old shape, so a payload Gatsby sends today still parses.
  z.object({ action: z.literal("create_event_plan") }).merge(createEventPlanSchema),
  z.object({ action: z.literal("copy_event") }).merge(copyEventSchema),
  z.object({ action: z.literal("update_series") }).merge(updateSeriesSchema),
]);

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;
  const [opportunities, tasks, messages, paperwork] = await Promise.all([
    db.listOpportunities({ includeHidden: true }), db.listTasks(), db.listMessages(), db.listPaperwork(),
  ]);
  return NextResponse.json({ context: schoolContext, opportunities, tasks, messages, paperwork });
}

export async function POST(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;
  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorResponse(400, "invalid management action");

  const input = parsed.data;
  try {
    switch (input.action) {
      case "create_event": return NextResponse.json({ ok: true, ...(await createEvent(input)) });
      case "log_hours": return NextResponse.json({ ok: true, ...(await logHours(input)) });
      case "adjust_hours": return NextResponse.json({ ok: true, ...(await adjustHours(input)) });
      case "assign_task": return NextResponse.json({ ok: true, ...(await assignTask(input)) });
      case "move_task": return NextResponse.json({ ok: true, ...(await moveTask(input)) });
      case "send_message": return NextResponse.json({ ok: true, ...(await sendMessage(input)) });
      case "file_paperwork": return NextResponse.json({ ok: true, ...(await filePaperwork(input)) });
      case "move_paperwork": return NextResponse.json({ ok: true, ...(await movePaperwork(input)) });
      case "update_opportunity": return NextResponse.json({ ok: true, ...(await updateOpportunity(input)) });
      case "delete_opportunity": return NextResponse.json({ ok: true, ...(await deleteOpportunity(input)) });
      case "cancel_signup": return NextResponse.json({ ok: true, ...(await cancelSignup(input)) });
      case "set_attendance": return NextResponse.json({ ok: true, ...(await setAttendance(input)) });
      case "set_student_profile": return NextResponse.json({ ok: true, ...(await setStudentProfile(input)) });
      case "resolve_triage_card": return NextResponse.json({ ok: true, ...(await resolveTriageCard(input)) });
      case "create_announcement": return NextResponse.json({ ok: true, ...(await createAnnouncement(input)) });
      case "delete_announcement": return NextResponse.json({ ok: true, ...(await deleteAnnouncement(input)) });
      case "create_event_plan": return NextResponse.json({ ok: true, ...(await createEventPlan(input)) });
      case "copy_event": return NextResponse.json({ ok: true, ...(await copyEvent(input)) });
      case "update_series": return NextResponse.json({ ok: true, ...(await updateSeries(input)) });
    }
  } catch (error) {
    if (error instanceof ActionError) return errorResponse(error.status, error.message);
    return errorResponse(500, error instanceof Error ? error.message : "management action failed");
  }
}
