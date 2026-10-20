import { z } from "zod";
import { getSession } from "@/lib/auth";
import { publicActionError } from "@/lib/data/errors";

/** Shared result shape for every server action. */
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

/** Day-to-day ASB work: staff and admins alike. */
export async function requireStaff(message = "Not signed in as ASB staff."): Promise<Session> {
  const session = await getSession();
  if (!session?.isStaff) throw new Error(message);
  return session;
}

/** Super-admin only (password resets, role management). */
export async function requireAdmin(message = "Only an ASB admin can do this."): Promise<Session> {
  const session = await getSession();
  if (!session?.isAdmin) throw new Error(message);
  return session;
}

/** An expected refusal whose message is safe to show the caller verbatim. */
export class ActionError extends Error {}

/** ActionError -> its message; ZodError -> its first issue message; anything else -> safe public message. */
export function actionErrorMessage(e: unknown, fallback: string): string {
  if (e instanceof ActionError) return e.message;
  if (e instanceof z.ZodError) return e.issues[0]?.message ?? fallback;
  return publicActionError(e, fallback);
}

/**
 * Guard + body + error mapping in one place. Validate input inside `fn` with
 * `schema.parse(input)`; the first ZodError message reaches the caller.
 * Pass `opts.guard` (e.g. () => requireAdmin("...")) for stricter access.
 */
export async function staffAction<T>(
  fallback: string,
  fn: (session: Session) => Promise<T>,
  opts?: { guard?: () => Promise<Session> },
): Promise<ActionResult<T>> {
  try {
    const session = await (opts?.guard ?? requireStaff)();
    return { ok: true, data: await fn(session) };
  } catch (e) {
    return { ok: false, error: actionErrorMessage(e, fallback) };
  }
}
