// Serves a hand-authored OpenAPI 3.1 spec describing the 19 narrow Gatsby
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

const schoolDateSchema = { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "A calendar date at the school (America/Los_Angeles), YYYY-MM-DD. Not an instant." };
const opportunityStatusSchema = { type: "string", enum: ["draft", "scheduled", "open", "closed", "archived"] };

// Mirrors opportunityScheduleSchema in src/lib/opportunities/schedule.ts, which
// is the schema the API actually validates against. Every variant requires an
// end date and may not span more than one school year (365 days).
const scheduleSchema = {
  description: "The repeat rule. Every variant must end, and may not span more than 365 days.",
  oneOf: [
    { type: "object", title: "Explicit dates", properties: { kind: { const: "dates" }, dates: { type: "array", minItems: 1, items: schoolDateSchema } }, required: ["kind", "dates"] },
    { type: "object", title: "Daily", properties: { kind: { const: "daily" }, interval: { type: "integer", minimum: 1, description: "Every N days." }, startsOn: schoolDateSchema, endsOn: schoolDateSchema }, required: ["kind", "interval", "startsOn", "endsOn"] },
    { type: "object", title: "Weekly", properties: { kind: { const: "weekly" }, interval: { type: "integer", minimum: 1, description: "Every N weeks." }, weekdays: { type: "array", minItems: 1, items: { type: "integer", minimum: 0, maximum: 6 }, description: "0 = Sunday .. 6 = Saturday." }, startsOn: schoolDateSchema, endsOn: schoolDateSchema }, required: ["kind", "interval", "weekdays", "startsOn", "endsOn"] },
    { type: "object", title: "Monthly by day of month", properties: { kind: { const: "monthly" }, mode: { const: "day_of_month" }, interval: { type: "integer", minimum: 1 }, dayOfMonth: { type: "integer", minimum: 1, maximum: 31, description: "Months without this day are skipped, never rolled forward." }, startsOn: schoolDateSchema, endsOn: schoolDateSchema }, required: ["kind", "mode", "interval", "dayOfMonth", "startsOn", "endsOn"] },
    { type: "object", title: "Monthly by weekday", properties: { kind: { const: "monthly" }, mode: { const: "weekday_of_month" }, interval: { type: "integer", minimum: 1 }, ordinal: { type: "integer", enum: [1, 2, 3, 4, -1], description: "-1 means the last." }, weekday: { type: "integer", minimum: 0, maximum: 6 }, startsOn: schoolDateSchema, endsOn: schoolDateSchema }, required: ["kind", "mode", "interval", "ordinal", "weekday", "startsOn", "endsOn"] },
  ],
};

// Mirrors shiftTemplateSchema in src/lib/opportunities/schedule.ts. The Gatsby
// bridge fills in school defaults for description, location, durationMinutes,
// hoursValue, and bonusHours, so only title, startTime, and capacity are required.
const shiftTemplateSchema = {
  type: "object",
  description: "What every occurrence of the series looks like.",
  properties: {
    title: { type: "string", minLength: 1 },
    description: { type: "string", default: "" },
    location: { type: "string", default: "Room 803" },
    startTime: { type: "string", pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", description: "24-hour wall-clock time at the school, HH:MM." },
    durationMinutes: { type: "integer", minimum: 1, maximum: 1440, default: 120 },
    capacity: { type: "integer", minimum: 0 },
    hoursValue: { type: "number", minimum: 0, default: 2, description: "Base hours earned when attendance is confirmed." },
    bonusHours: { type: "number", minimum: 0, default: 0, description: "Additive bonus on top of hoursValue, never a replacement for it." },
  },
  required: ["title", "startTime", "capacity"],
};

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
        "Nineteen narrowly-typed actions for the ASB assistant (\"Gatsby\") to manage events (one-off shifts and repeating multi-date event plans), hours, tasks, messages, paperwork, signups, attendance, student profiles, triage decisions, and announcements. Every call is audited under actor \"gatsby@sthsasb.com\".",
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
      "/manage/create-event-plan": op("create_event_plan", "Create a parent event with an optional repeating schedule and/or explicit dated shifts, in one atomic call. Use this instead of create_event whenever the event happens on more than one date.", {
        type: "object",
        properties: {
          name: { type: "string", minLength: 1, maxLength: 160, description: "The event as Mr. Pham thinks of it, e.g. \"Homecoming setup\"." },
          welcomeMessage: { type: "string", maxLength: 4000, default: "", description: "Shown once at the top of the event page." },
          category: { type: "string", maxLength: 120, default: "" },
          defaultLocation: { type: "string", minLength: 1, maxLength: 160, default: "Room 803" },
          color: { type: "string", minLength: 1, maxLength: 32, default: "#2c3e50" },
          series: { type: ["object", "null"], properties: { template: shiftTemplateSchema, schedule: scheduleSchema }, required: ["template", "schedule"], description: "The repeat rule. Omit or null for a one-off event." },
          shifts: { type: "array", description: "Explicit dated shifts, created IN ADDITION to any series occurrences.", items: { type: "object", properties: { startsAt: { type: "string", format: "date-time" }, endsAt: { type: "string", format: "date-time" }, template: shiftTemplateSchema }, required: ["startsAt", "endsAt", "template"] } },
          status: { ...opportunityStatusSchema, default: "draft" },
          publishAt: { type: ["string", "null"], format: "date-time", description: "Only meaningful when status is \"scheduled\"." },
          imageUrl: { type: ["string", "null"], format: "uri" },
        },
        required: ["name"],
      }),
      "/manage/copy-event": op("copy_event", "Duplicate an existing event onto a new first date. Shift structure and relative timing survive (a three-day event stays three days long); signups, attendance, and earned hours are NEVER copied. Created as a draft unless status says otherwise.", {
        type: "object",
        properties: {
          eventId: { type: "string", minLength: 1, description: "The parent event's id — NOT an opportunityId." },
          firstDate: schoolDateSchema,
          name: { type: "string", minLength: 1, maxLength: 160, description: "Name for the copy. Defaults to the source event's name." },
          status: opportunityStatusSchema,
        },
        required: ["eventId", "firstDate"],
      }),
      "/manage/update-series": op("update_series", "Edit a repeating event through one of its occurrences. Always confirm the scope with the organizer before calling: \"occurrence\" changes only that date and detaches it from the series, \"future\" changes that date and every later one, \"series\" changes every date including past ones.", {
        type: "object",
        properties: {
          seriesId: { type: "string", minLength: 1 },
          opportunityId: { type: "string", minLength: 1, description: "The dated occurrence the edit is made through." },
          scope: { type: "string", enum: ["occurrence", "future", "series"] },
          template: { ...shiftTemplateSchema, required: [], description: "Partial patch — only the fields given change." },
          schedule: { ...scheduleSchema, description: "New repeat rule. Only valid at scope \"future\" or \"series\"." },
        },
        required: ["seriesId", "opportunityId", "scope"],
      }),
    },
  };

  return NextResponse.json(spec);
}

export async function POST() {
  return errorResponse(405, "use GET to fetch the spec");
}
