import { isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_NAV_ITEMS } from "@/lib/nav";

const state = vi.hoisted(() => ({
  listOpportunities: vi.fn(),
  getCachedRoster: vi.fn(),
  getCachedTriageCards: vi.fn(),
  getSession: vi.fn(),
}));

vi.mock("@/lib/data", () => ({ db: { listOpportunities: state.listOpportunities, listPendingStaff: async () => [], getSettings: async () => ({}) } }));
vi.mock("@/lib/data/admin-cache", () => ({
  getCachedRoster: state.getCachedRoster,
  getCachedTriageCards: state.getCachedTriageCards,
  getCachedAudit: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getSession: state.getSession }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("@/lib/students", () => ({
  isStudentEmail: (email: string) => email.endsWith("@students.esuhsd.org"),
  properName: (name: string) => name,
}));
vi.mock("@/components/admin/password-reset-card", () => ({ PasswordResetCard: () => null }));

import { isFirstRun } from "../dashboard-model";
import { MetricTiles } from "../page";
import AdminError from "../error";
import AdminNotFound from "../not-found";

function walk(node: ReactNode, out: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (isValidElement(node)) {
    out.push(node as ReactElement);
    walk((node.props as { children?: ReactNode }).children, out);
  }
  return out;
}

beforeEach(() => {
  vi.clearAllMocks();
  state.listOpportunities.mockResolvedValue([]);
  state.getCachedRoster.mockResolvedValue([]);
  state.getCachedTriageCards.mockResolvedValue([]);
});

describe("admin nav", () => {
  it("has the four groups in order, each starting with a section label", () => {
    const sections = ADMIN_NAV_ITEMS.filter((i) => i.section).map((i) => i.section);
    expect(sections).toEqual(["Today", "Events", "People", "Admin"]);
    expect(ADMIN_NAV_ITEMS.find((i) => i.href === "/admin/settings")?.section).toBeUndefined();
    expect(ADMIN_NAV_ITEMS.map((i) => i.href)).toEqual(expect.arrayContaining(["/admin", "/admin/triage", "/admin/audit"]));
  });
});

describe("first run", () => {
  it("is true only when there are no events and no students", () => {
    expect(isFirstRun({ opportunityCount: 0, studentCount: 0 })).toBe(true);
    expect(isFirstRun({ opportunityCount: 1, studentCount: 0 })).toBe(false);
    expect(isFirstRun({ opportunityCount: 0, studentCount: 3 })).toBe(false);
  });

  it("shows a three step guide on an empty install", async () => {
    const guide = (await MetricTiles()) as ReactElement;
    const out = (guide.type as () => ReactElement)();
    const steps = walk(out).filter((e) => (e.props as { "data-step"?: number })["data-step"] !== undefined);
    expect(steps).toHaveLength(3);
  });
});

describe("orange is for attendance only", () => {
  it("tones only the attendance tile as warn", async () => {
    state.getCachedTriageCards.mockResolvedValue([{ kind: "attendance" }, { kind: "staffing" }, { kind: "club_review" }]);
    state.getCachedRoster.mockResolvedValue([{ email: "a@students.esuhsd.org", name: "A", totalHours: 0 }]);
    const out = await MetricTiles();
    const tiles = walk(out).filter((e) => typeof e.type !== "string" && "label" in (e.props as object));
    const tones = Object.fromEntries(tiles.map((t) => [(t.props as { label: string }).label, (t.props as { tone?: string }).tone]));
    expect(tones["Attendance to confirm"]).toBe("warn");
    for (const [label, tone] of Object.entries(tones)) {
      if (label !== "Attendance to confirm") expect(tone ?? "default").toBe("default");
    }
  });
});

describe("settings", () => {
  it("is one page without an Appearance section", async () => {
    state.getSession.mockResolvedValue({ isStaff: true, isAdmin: true });
    const { default: Settings } = await import("../settings/page");
    const root = Settings({ searchParams: Promise.resolve({}), params: Promise.resolve({}) } as never) as ReactElement<{ children: ReactElement }>;
    const inner = root.props.children;
    const content = await (inner.type as (p: unknown) => Promise<ReactElement>)(inner.props);
    const text = JSON.stringify(content, (_k, v) => (typeof v === "function" ? undefined : v));
    expect(text).not.toMatch(/Appearance/i);
    expect(text).toMatch(/Security/);
    expect(text).toMatch(/Hotkeys/);
  });
});

describe("admin boundaries", () => {
  it("exports an error and a not-found screen", () => {
    expect(isValidElement(AdminError({ error: new Error("x"), retry: () => {} }))).toBe(true);
    expect(isValidElement(AdminNotFound())).toBe(true);
  });
});
