import type { ActionResult } from "@/lib/actions";

type Notify = { success: (message: string) => void; error: (message: string) => void };

/**
 * The one revert flow shared by the deck's "Undo" and the history panel's
 * "Revert" / "Revert from here": run the server action, tell the user the
 * server's honest message (or the fallback if it threw), hand success data on.
 */
export async function runRevert<T extends { message: string }>(
  action: () => Promise<ActionResult<T>>,
  opts: { fallback: string; notify: Notify; onDone?: (data: T) => void },
): Promise<ActionResult<T>> {
  let result: ActionResult<T>;
  try {
    result = await action();
  } catch {
    result = { ok: false, error: opts.fallback };
  }
  if (result.ok) {
    opts.notify.success(result.data.message);
    opts.onDone?.(result.data);
  } else {
    opts.notify.error(result.error);
  }
  return result;
}

/** How many rows "Revert from here" will undo: the row plus every newer
 *  not-yet-reverted row. `entries` is newest first. */
export function countRevertFrom(entries: { id: string; revertedAt?: string | null }[], id: string): number {
  const index = entries.findIndex((e) => e.id === id);
  if (index === -1) return 0;
  return entries.slice(0, index + 1).filter((e) => !e.revertedAt).length;
}
