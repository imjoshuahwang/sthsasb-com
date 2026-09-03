import { beforeEach, describe, expect, it, vi } from "vitest";

const manageState = vi.hoisted(() => ({
  copyEvent: vi.fn(),
  createEventPlan: vi.fn(),
  updateSeries: vi.fn(),
}));

vi.mock("@/app/api/gatsby/_lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/app/api/gatsby/_lib/auth")>();
  return { ...actual, requireGatsbyAuth: () => null };
});
vi.mock("@/app/api/gatsby/manage/_lib/actions", () => {
  class ActionError extends Error {
    constructor(readonly status: number, message: string) {
      super(message);
    }
  }
  const schema = { safeParse: () => ({ success: true, data: {} }) };
  return {
    ActionError,
    copyEventSchema: schema,
    createEventPlanSchema: schema,
    updateSeriesSchema: schema,
    copyEvent: manageState.copyEvent,
    createEventPlan: manageState.createEventPlan,
    updateSeries: manageState.updateSeries,
  };
});

import { ActionError } from "../_lib/actions";
import { POST as copyEventPost } from "../copy-event/route";
import { POST as createEventPlanPost } from "../create-event-plan/route";
import { POST as updateSeriesPost } from "../update-series/route";

const routes = [
  ["copy_event", copyEventPost, manageState.copyEvent],
  ["create_event_plan", createEventPlanPost, manageState.createEventPlan],
  ["update_series", updateSeriesPost, manageState.updateSeries],
] as const;

function request() {
  return new Request("https://sthsasb.com/api/gatsby/manage/test", {
    method: "POST",
    body: "{}",
    headers: { "content-type": "application/json" },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Gatsby management route error boundaries", () => {
  it("redacts unexpected errors from every changed management route", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [context, post, action] of routes) {
      action.mockRejectedValueOnce(new Error(`private database detail for ${context}`));

      const response = await post(request() as never);

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: "Something went wrong processing that request." });
      expect(consoleError).toHaveBeenCalledWith(`gatsby/manage:${context}`, expect.any(Error));
    }
  });

  it("preserves intentional ActionError status and message for every changed route", async () => {
    for (const [, post, action] of routes) {
      action.mockRejectedValueOnce(new ActionError(409, "Caller can fix this."));

      const response = await post(request() as never);

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ error: "Caller can fix this." });
    }
  });
});
