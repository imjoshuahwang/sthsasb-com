import { mockDb } from "../mock";
import { describeBackendContract } from "./contract/backend-contract";

// makeBackend runs before every test: drop the in-memory store so each test
// starts from a fresh (lazily re-seeded) state.
describeBackendContract("mock", () => {
  delete (globalThis as { __asbStore?: unknown }).__asbStore;
  return mockDb;
});
