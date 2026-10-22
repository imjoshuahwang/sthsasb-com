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
