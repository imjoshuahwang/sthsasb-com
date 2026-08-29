import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/data";
import { schoolContext } from "@/lib/gatsby/school-context";
import { errorResponse, requireGatsbyAuth } from "../_lib/auth";

const actor = "gatsby@sthsasb.com";
const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_event"), title: z.string().min(1).max(160), description: z.string().max(4000).default(""),
    location: z.string().min(1).max(160), startsAt: z.string().datetime(), endsAt: z.string().datetime(),
    capacity: z.number().int().min(1).max(1000), hoursValue: z.number().min(0).max(24),
    status: z.enum(["draft", "scheduled", "open"]).default("draft"),
  }),
  z.object({ action: z.literal("log_hours"), studentEmail: z.string().email(), studentName: z.string().min(1).max(160), hours: z.number().finite().refine((value) => value !== 0), note: z.string().max(1000).optional() }),
  // Correction path (gap 4): amends an existing hours total with a signed
  // compensating entry rather than silently editing history — the note is
  // required so the audit log always shows who changed what and why.
  z.object({ action: z.literal("adjust_hours"), studentEmail: z.string().email(), studentName: z.string().min(1).max(160), hours: z.number().finite().refine((value) => value !== 0), note: z.string().min(1).max(1000) }),
  z.object({ action: z.literal("assign_task"), title: z.string().min(1).max(240), event: z.string().max(120).nullable().optional(), assignee: z.string().max(160).nullable().optional(), stage: z.enum(["backlog", "in_progress", "review", "completed"]).default("backlog") }),
  z.object({ action: z.literal("move_task"), id: z.string().min(1), stage: z.enum(["backlog", "in_progress", "review", "completed"]) }),
  z.object({ action: z.literal("send_message"), channel: z.enum(["mr-pham", "homecoming", "rallies", "fundraisers"]), body: z.string().min(1).max(4000) }),
  z.object({ action: z.literal("file_paperwork"), title: z.string().min(1).max(240), type: z.string().min(1).max(120), driveUrl: z.string().url().nullable().optional(), state: z.enum(["draft", "submitted", "under_review", "approved", "tabled", "rejected", "completed"]).default("draft") }),
  z.object({ action: z.literal("move_paperwork"), id: z.string().min(1), state: z.enum(["draft", "submitted", "under_review", "approved", "tabled", "rejected", "completed"]) }),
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
      case "create_event": {
        if (new Date(input.endsAt) <= new Date(input.startsAt)) return errorResponse(400, "end time must be after start time");
        const event = await db.createOpportunity({ ...input, category: "", startsAt: new Date(input.startsAt).toISOString(), endsAt: new Date(input.endsAt).toISOString(), color: "#2c3e50", imageUrl: null, publishAt: null, createdBy: actor });
        return NextResponse.json({ ok: true, event });
      }
      case "log_hours": return NextResponse.json({ ok: true, hours: await db.adjustHours({ studentEmail: input.studentEmail, studentName: input.studentName, hours: input.hours, note: input.note, source: "gatsby", actor }) });
      case "adjust_hours": return NextResponse.json({ ok: true, hours: await db.adjustHours({ studentEmail: input.studentEmail, studentName: input.studentName, hours: input.hours, note: input.note, source: "gatsby", actor }) });
      case "assign_task": return NextResponse.json({ ok: true, task: await db.createTask({ title: input.title, event: input.event ?? null, assignee: input.assignee ?? null, stage: input.stage, createdBy: actor }) });
      case "move_task": return NextResponse.json({ ok: true, task: await db.updateTaskStage(input.id, input.stage, actor) });
      case "send_message": return NextResponse.json({ ok: true, message: await db.sendMessage({ channel: input.channel, body: input.body, author: "Gatsby" }) });
      case "file_paperwork": return NextResponse.json({ ok: true, paperwork: await db.createPaperwork({ title: input.title, type: input.type, driveUrl: input.driveUrl ?? null, state: input.state, createdBy: actor }) });
      case "move_paperwork": return NextResponse.json({ ok: true, paperwork: await db.updatePaperworkState(input.id, input.state, actor) });
    }
  } catch (error) {
    return errorResponse(500, error instanceof Error ? error.message : "management action failed");
  }
}
