// Expected rejections, told apart from real failures.
//
// Both backends refuse a signup for a closed, unpublished, finished or
// deleted shift by throwing. Until this existed every one of those throws
// looked identical to "the database fell over" at the HTTP boundary. A 409
// tells a caller to stop and give the student a useful answer rather than retry
// a rejection forever.
//
// Anything that is NOT a DataRejection stays a 500 on purpose: an insert that
// failed, a lookup that errored, a resolution that came back empty are all
// genuinely broken and must not be dressed up as a polite refusal.
//
// Per AGENTS.md, mock.ts and supabase.ts throw the SAME rejections with the
// same status and the same message. A rejection added to one backend only is
// a divergence that no single-backend test can see.

export class DataRejection extends Error {
  /** HTTP status an API route should answer with. */
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "DataRejection";
    this.status = status;
  }
}

/** True for a refusal the caller asked for, false for a failure. Written as a
 *  duck-type check rather than `instanceof` because the mock and Supabase
 *  modules can be loaded through different module instances (the test resolve
 *  hook, Next's server/client graphs), and `instanceof` across two copies of
 *  the same class is silently false — which would turn every rejection back
 *  into a 500 exactly where this file exists to prevent it. */
export function isDataRejection(err: unknown): err is DataRejection {
  return (
    err instanceof Error
    && err.name === "DataRejection"
    && typeof (err as DataRejection).status === "number"
  );
}

/** Maps unknown backend failures to a stable, actionable public response. */
export function publicActionError(error: unknown, fallback: string): string {
  if (isDataRejection(error)) return error.message;
  return fallback;
}

/** SQLSTATEs the 0030+ RPCs raise on purpose, as DataRejections. Anything
 *  else returns null and stays a real failure. */
const GZ_STATUS: Record<string, number> = { GZ007: 409, GZ009: 404, GZ011: 422 };

export function rejectionFromPgError(error: { code?: string; message: string }): DataRejection | null {
  // 23P01: the one-student-no-overlap EXCLUDE on signups (a shift edit can trip it too).
  if (error.code === "23P01") return new DataRejection(409, "You're already signed up for another shift at that time.");
  const status = error.code ? GZ_STATUS[error.code] : undefined;
  return status === undefined ? null : new DataRejection(status, error.message);
}
