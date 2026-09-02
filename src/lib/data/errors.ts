// Expected rejections, told apart from real failures.
//
// Both backends refuse a signup for a closed, unpublished, finished or
// deleted shift by throwing. Until this existed every one of those throws
// looked identical to "the database fell over" at the HTTP boundary, so
// POST /api/gatsby/signup answered 500 to "that event has already ended" —
// a bot retrying a 500 retries forever, while a 409 tells it to stop and say
// something useful to the student.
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
