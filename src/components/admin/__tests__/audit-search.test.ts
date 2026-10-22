import { describe, expect, it } from "vitest";
import { filterAudit } from "../audit-table";
import type { AuditEvent } from "@/lib/types";

const ev = (o: Partial<AuditEvent>): AuditEvent =>
  ({ id: "1", at: "2026-09-03T10:00:00Z", actor: "a@x.org", action: "hours.add", entity: "Ana Lee", detail: "+2h", ...o }) as AuditEvent;

describe("filterAudit", () => {
  const events = [
    ev({ id: "1" }),
    ev({ id: "2", action: "signup.remove", entity: "Bo", detail: "no-show", actor: "m@x.org" }),
  ];
  const label = (a: string) => (a === "m@x.org" ? "ASB Advisor" : a);

  it("filters by type and searches actor name, entity, detail, action", () => {
    expect(filterAudit(events, "all", "", label)).toHaveLength(2);
    expect(filterAudit(events, "signup", "", label).map((e) => e.id)).toEqual(["2"]);
    expect(filterAudit(events, "all", "advisor", label).map((e) => e.id)).toEqual(["2"]);
    expect(filterAudit(events, "all", "ANA", label).map((e) => e.id)).toEqual(["1"]);
    expect(filterAudit(events, "all", "no-show", label).map((e) => e.id)).toEqual(["2"]);
  });
});
