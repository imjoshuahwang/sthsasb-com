"use client";

import { useCallback, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/actions";

export type FeedbackTone = "success" | "error";
export interface ActionFeedback {
  tone: FeedbackTone;
  message: string;
}

/** Result -> what the UI should say. Errors are always the server's honest message. */
export function feedbackFor<T>(result: ActionResult<T>, successMessage: string): ActionFeedback {
  return result.ok
    ? { tone: "success", message: successMessage }
    : { tone: "error", message: result.error };
}

/**
 * One way for admin buttons to call a server action: tracks pending, runs the
 * action, and keeps a `{tone, message}` feedback for a toast or inline line.
 * `run` resolves with the raw result so callers can use `data` or navigate.
 */
export function useAdminAction() {
  const [pending, startTransition] = useTransition();
  const [feedback, setFeedback] = useState<ActionFeedback | null>(null);

  const run = useCallback(
    <T,>(action: () => Promise<ActionResult<T>>, successMessage = "Done."): Promise<ActionResult<T>> =>
      new Promise((resolve) => {
        setFeedback(null);
        startTransition(async () => {
          let result: ActionResult<T>;
          try {
            result = await action();
          } catch {
            result = { ok: false, error: "Something went wrong. Try again." };
          }
          setFeedback(feedbackFor(result, successMessage));
          resolve(result);
        });
      }),
    [],
  );

  return { pending, run, feedback, clearFeedback: () => setFeedback(null) };
}
