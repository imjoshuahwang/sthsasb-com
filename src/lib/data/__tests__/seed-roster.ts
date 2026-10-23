import { store } from "../mock/store";

/** Mock twin of the roster row the students FK needs (0030). */
export function seedMockRoster(email: string, studentId = "12345678") {
  const key = email.trim().toLowerCase();
  if (store().roster.has(key)) return;
  store().roster.set(key, {
    email: key, studentId, firstName: "Test", lastName: "Student", preferredName: null,
    gradeLevel: null, active: true, source: "manual", importBatch: null,
  });
}

/** Test-only: mock writes now need a roster row (#245), so fixtures that mint
 *  throwaway student emails get one on first write. Patches the object in place.
 *  `except` leaves a method strict so a test can exercise the roster refusal. */
export function rosterOnWrite<T extends { signUp: unknown; adjustHours: unknown; createHoursRequest: unknown; sendStudentMessage: unknown }>(db: T, opts: { except?: string[] } = {}): T {
  const d = db as unknown as Record<string, (i: { studentEmail: string }) => Promise<unknown>>;
  for (const k of ["signUp", "adjustHours", "createHoursRequest", "sendStudentMessage"]) {
    if (opts.except?.includes(k)) continue;
    const orig = d[k].bind(db);
    d[k] = (i) => { seedMockRoster(i.studentEmail); return orig(i); };
  }
  return db;
}
