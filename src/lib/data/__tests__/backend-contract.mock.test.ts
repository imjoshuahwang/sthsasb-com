import { mockDb } from "../mock";
import { describeBackendContract } from "./contract/backend-contract";
import { rosterOnWrite, seedMockRoster } from "./seed-roster";

// makeBackend runs before every test: drop the in-memory store so each test
// starts from a fresh (lazily re-seeded) state. Student writes need a roster
// row (0030), which the Supabase side gets from its fixture.
// adjustHours stays strict so the not-on-roster refusal is real; the contract rosters via createAccount.
describeBackendContract("mock", () => {
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  return {
    ...rosterOnWrite({ ...mockDb }, { except: ["adjustHours"] }),
    // Supabase rosters a student at createAccount; the mock twin does it here (recap needs the roster row, #197).
    createAccount: (i) => { if (i.role === "student") seedMockRoster(i.email); return mockDb.createAccount(i); },
    setStudentProfile: (i) => { seedMockRoster(i.email); return mockDb.setStudentProfile(i); },
    setStudentGrade: (i) => { seedMockRoster(i.email); return mockDb.setStudentGrade(i); },
  };
});
