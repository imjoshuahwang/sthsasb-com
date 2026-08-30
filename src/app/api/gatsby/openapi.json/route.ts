// Serves a hand-authored OpenAPI 3.1 spec describing the 16 narrow Gatsby
// management actions under /api/gatsby/manage/* (see ../manage/_lib/actions.ts
// for the actual schemas/handlers this documents — kept in sync by hand since
// there's no zod-to-openapi dependency in this repo; if a schema in
// actions.ts changes, update the matching `requestBody` below).
//
// This is what Open WebUI's "OpenAPI tool server" feature fetches when you
// register `http://<host>/api/gatsby` as a tool server — Open WebUI appends
// `/openapi.json` to whatever base URL you give it. `servers[0].url` below is
// derived from the incoming request's own origin, so it's correct whether a
// human is Browse-testing this from localhost or the Open WebUI Docker
// container is fetching it via `host.docker.internal`.
import { NextRequest, NextResponse } from "next/server";
import { requireGatsbyAuth, errorResponse } from "../_lib/auth";

const okResponse = {
  description: "Action applied.",
  content: { "application/json": { schema: { type: "object", properties: { ok: { type: "boolean", const: true } }, required: ["ok"] } } },
};
const errorResponseSchema = {
  description: "Validation or action error.",
  content: { "application/json": { schema: { type: "object", properties: { error: { type: "string" } }, required: ["error"] } } },
};

function op(operationId: string, summary: string, requestSchema: Record<string, unknown>) {
  return {
    post: {
      operationId,
      summary,
      requestBody: { required: true, content: { "application/json": { schema: requestSchema } } },
      responses: { "200": okResponse, "400": errorResponseSchema, "401": errorResponseSchema, "500": errorResponseSchema },
    },
  };
}

const stageSchema = { type: "string", enum: ["backlog", "in_progress", "review", "completed"] };
const paperworkStateSchema = { type: "string", enum: ["draft", "submitted", "under_review", "approved", "tabled", "rejected", "completed"] };

export async function GET(req: NextRequest) {
  const authError = requireGatsbyAuth(req);
  if (authError) return authError;

  const origin = new URL(req.url).origin;
  const spec = {
    openapi: "3.1.0",
    info: {
      title: "STHS ASB — Gatsby management bridge",
      description:
        "Sixteen narrowly-typed actions for the ASB assistant (\"Gatsby\") to manage events, hours, tasks, messages, paperwork, signups, attendance, student profiles, triage decisions, and announcements. Every call is audited under actor \"gatsby@sthsasb.com\".",
      version: "1.0.0",
    },
    servers: [{ url: `${origin}/api/gatsby` }],
    security: [{ bearerAuth: [] }],
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer", description: "GATSBY_SHARED_SECRET, sent as `Authorization: Bearer <secret>`." },
      },
    },
    paths: {
      "/manage/create-event": op("create_event", "Create a new ASB event/opportunity.", {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 160 },
          description: { type: "string", maxLength: 4000, default: "" },
          location: { type: "string", minLength: 1, maxLength: 160 },
          startsAt: { type: "string", format: "date-time" },
          endsAt: { type: "string", format: "date-time" },
          capacity: { type: "integer", minimum: 1, maximum: 1000 },
          hoursValue: { type: "number", minimum: 0, maximum: 24 },
          status: { type: "string", enum: ["draft", "scheduled", "open"], default: "draft" },
        },
        required: ["title", "location", "startsAt", "endsAt", "capacity", "hoursValue"],
      }),
      "/manage/log-hours": op("log_hours", "Grant a student volunteer hours for an event.", {
        type: "object",
        properties: {
          studentEmail: { type: "string", format: "email" },
          studentName: { type: "string", minLength: 1, maxLength: 160 },
          hours: { type: "number", description: "Nonzero. Positive to grant." },
          note: { type: "string", maxLength: 1000 },
        },
        required: ["studentEmail", "studentName", "hours"],
      }),
      "/manage/adjust-hours": op("adjust_hours", "Correct a student's hours total with a required, audited reason (a signed compensating entry, not an edit to history).", {
        type: "object",
        properties: {
          studentEmail: { type: "string", format: "email" },
          studentName: { type: "string", minLength: 1, maxLength: 160 },
          hours: { type: "number", description: "Nonzero. Negative to subtract." },
          note: { type: "string", minLength: 1, maxLength: 1000, description: "Required — always state why this correction is happening." },
        },
        required: ["studentEmail", "studentName", "hours", "note"],
      }),
      "/manage/assign-task": op("assign_task", "Add a task to the ASB project board.", {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 240 },
          event: { type: ["string", "null"], maxLength: 120 },
          assignee: { type: ["string", "null"], maxLength: 160 },
          stage: { ...stageSchema, default: "backlog" },
        },
        required: ["title"],
      }),
      "/manage/move-task": op("move_task", "Move a task to a new board stage.", {
        type: "object",
        properties: { id: { type: "string", minLength: 1 }, stage: stageSchema },
        required: ["id", "stage"],
      }),
      "/manage/send-message": op("send_message", "Post a message to a team channel.", {
        type: "object",
        properties: {
          channel: { type: "string", enum: ["mr-pham", "homecoming", "rallies", "fundraisers"] },
          body: { type: "string", minLength: 1, maxLength: 4000 },
        },
        required: ["channel", "body"],
      }),
      "/manage/file-paperwork": op("file_paperwork", "File a new paperwork/tracking item.", {
        type: "object",
        properties: {
          title: { type: "string", minLength: 1, maxLength: 240 },
          type: { type: "string", minLength: 1, maxLength: 120 },
          driveUrl: { type: ["string", "null"], format: "uri" },
          state: { ...paperworkStateSchema, default: "draft" },
        },
        required: ["title", "type"],
      }),
      "/manage/move-paperwork": op("move_paperwork", "Advance a paperwork item to a new state.", {
        type: "object",
        properties: { id: { type: "string", minLength: 1 }, state: paperworkStateSchema },
        required: ["id", "state"],
      }),
      "/manage/update-opportunity": op("update_opportunity", "Edit fields on an existing event/opportunity. Omit any field to leave it unchanged.", {
        type: "object",
        properties: {
          id: { type: "string", minLength: 1 },
          title: { type: "string", minLength: 1 },
          location: { type: "string", minLength: 1 },
          category: { type: "string" },
          capacity: { type: "integer", minimum: 1 },
          hoursValue: { type: "number", minimum: 0 },
          status: { type: "string", enum: ["draft", "scheduled", "open", "closed", "archived"] },
          color: { type: "string", minLength: 1 },
        },
        required: ["id"],
      }),
      "/manage/delete-opportunity": op("delete_opportunity", "Delete an event/opportunity.", {
        type: "object", properties: { id: { type: "string", minLength: 1 } }, required: ["id"],
      }),
      "/manage/cancel-signup": op("cancel_signup", "Cancel a student's signup for an event.", {
        type: "object",
        properties: { signupId: { type: "string", minLength: 1 }, reason: { type: "string", maxLength: 500 } },
        required: ["signupId"],
      }),
      "/manage/set-attendance": op("set_attendance", "Mark a signup as attended or not.", {
        type: "object",
        properties: { signupId: { type: "string", minLength: 1 }, attended: { type: "boolean" } },
        required: ["signupId", "attended"],
      }),
      "/manage/set-student-profile": op("set_student_profile", "Create or update a student's ASB profile. officerRole must be null exactly when officerScope is \"none\".", {
        type: "object",
        properties: {
          email: { type: "string", format: "email" },
          name: { type: "string", minLength: 1, maxLength: 160 },
          gradeLevel: { type: ["integer", "null"], enum: [9, 10, 11, 12, null] },
          studentId: { type: ["string", "null"], maxLength: 60 },
          asbPeriod: { type: ["string", "null"], maxLength: 60 },
          officerScope: { type: "string", enum: ["none", "class", "exec_board"] },
          officerRole: { type: ["string", "null"], enum: ["president", "vice_president", "secretary", "publicist", "treasurer", "event_coordinator", null] },
        },
        required: ["email", "name", "gradeLevel", "studentId", "asbPeriod", "officerScope", "officerRole"],
      }),
      "/manage/resolve-triage-card": op("resolve_triage_card", "Resolve a pending triage card with a decision.", {
        type: "object",
        properties: { cardId: { type: "string", minLength: 1 }, decision: { type: "string", enum: ["yes", "no", "remind_later"] } },
        required: ["cardId", "decision"],
      }),
      "/manage/create-announcement": op("create_announcement", "Post a new site-wide announcement.", {
        type: "object",
        properties: {
          body: { type: "string", minLength: 1, maxLength: 280 },
          activeUntil: { type: ["string", "null"], format: "date-time" },
          kind: { type: "string", enum: ["info", "event", "urgent"], default: "info" },
        },
        required: ["body"],
      }),
      "/manage/delete-announcement": op("delete_announcement", "Delete an announcement.", {
        type: "object", properties: { id: { type: "string", minLength: 1 } }, required: ["id"],
      }),
    },
  };

  return NextResponse.json(spec);
}

export async function POST() {
  return errorResponse(405, "use GET to fetch the spec");
}
