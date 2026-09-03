import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminState = vi.hoisted(() => ({
  listOpportunities: vi.fn(),
  listClubForms: vi.fn(),
  listTriageHistory: vi.fn(),
  getCachedRoster: vi.fn(),
  getCachedTriageCards: vi.fn(),
  getCachedAudit: vi.fn(),
}));

vi.mock("@/lib/data", () => ({
  db: {
    listOpportunities: adminState.listOpportunities,
    listClubForms: adminState.listClubForms,
    listTriageHistory: adminState.listTriageHistory,
  },
}));
vi.mock("@/lib/data/admin-cache", () => ({
  getCachedRoster: adminState.getCachedRoster,
  getCachedTriageCards: adminState.getCachedTriageCards,
  getCachedAudit: adminState.getCachedAudit,
}));
vi.mock("@/lib/students", () => ({
  isStudentEmail: (email: string) => email.endsWith("@students.esuhsd.org"),
  properName: (name: string) => name,
}));
vi.mock("@/components/admin/audit-badge", () => ({ AuditBadge: () => null }));
vi.mock("@/components/admin/calendar-qr-dialog", () => ({ CalendarQrDialog: () => null }));
vi.mock("@/components/admin/month-calendar", () => ({ MonthCalendar: () => null }));
vi.mock("@/components/admin/opportunity-planner/planner-launcher", () => ({ NewEventButton: () => null }));
vi.mock("@/components/admin/triage-deck", () => ({ TriageDeck: () => null }));
vi.mock("@/components/admin/triage-gestures", () => ({ TriageGestures: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/components/admin/triage-history-panel", () => ({ TriageHistoryPanel: () => null }));
vi.mock("@/components/ui/button", () => ({ Button: () => null }));
vi.mock("@/components/ui/skeleton", () => ({ Skeleton: () => null }));
vi.mock("@/components/shell/page-header", () => ({ PageHeader: () => null }));
vi.mock("@/components/shell/stat-tile", () => ({ StatTile: () => null }));
vi.mock("@/components/shell/empty-state", () => ({ EmptyState: () => null }));

import AdminDashboardPage from "../page";
import AdminCalendarPage from "../calendar/page";
import AdminStudentsPage from "../students/page";
import AdminTriagePage from "../triage/page";

type UnknownProps = Record<string, unknown>;

function elementChildren(element: ReactElement): ReactElement[] {
  const children = (element.props as { children?: ReactNode }).children;
  return Children.toArray(children).filter(isValidElement) as ReactElement[];
}

async function invokeAsyncElement(element: ReactElement): Promise<ReactElement> {
  const component = element.type as (props: UnknownProps) => Promise<ReactElement>;
  return component(element.props as UnknownProps);
}

function propsOf<T>(element: ReactElement): T {
  return element.props as T;
}

function opportunity() {
  return {
    id: "late-shift",
    eventId: "event-late",
    title: "Late setup",
    description: "Setup",
    location: "Gym",
    category: "Events",
    startsAt: "2099-09-04T01:00:00.000Z",
    endsAt: "2099-09-04T03:00:00.000Z",
    capacity: 10,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    status: "open" as const,
    createdBy: "advisor@esuhsd.org",
    createdAt: "2099-01-01T00:00:00.000Z",
    seriesId: null,
    confirmedCount: 0,
    waitlistCount: 0,
    spotsLeft: 10,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  adminState.listOpportunities.mockResolvedValue([]);
  adminState.listClubForms.mockResolvedValue([]);
  adminState.listTriageHistory.mockResolvedValue([]);
  adminState.getCachedRoster.mockResolvedValue([]);
  adminState.getCachedTriageCards.mockResolvedValue([]);
  adminState.getCachedAudit.mockResolvedValue([]);
});

describe("admin server pages", () => {
  it("validates Calendar query state and assigns a UTC-midnight event to its school date", async () => {
    adminState.listOpportunities.mockResolvedValue([opportunity()]);
    const root = AdminCalendarPage({
      searchParams: Promise.resolve({ date: "not-a-date", month: "2099-99" }),
    });
    const suspense = elementChildren(root)[1];
    const contentElement = propsOf<{ children: ReactElement }>(suspense).children;

    const content = await invokeAsyncElement(contentElement);
    const calendar = elementChildren(content)[0];
    const calendarProps = propsOf<{
      entries: { date: string }[];
      initialMonth: string | null;
      selectedDate: string | null;
    }>(calendar);

    expect(calendarProps.initialMonth).toBeNull();
    expect(calendarProps.selectedDate).toBeNull();
    expect(calendarProps.entries).toEqual([expect.objectContaining({ date: "2099-09-03" })]);
  });

  it("formats the dashboard's late UTC event using the school civil date", async () => {
    adminState.listOpportunities.mockResolvedValue([opportunity()]);
    const root = AdminDashboardPage();
    const panelGrid = elementChildren(root)[2];
    const comingUpPanel = elementChildren(panelGrid)[1];
    const suspense = propsOf<{ children: ReactElement }>(comingUpPanel).children;
    const comingUpElement = propsOf<{ children: ReactElement }>(suspense).children;

    const list = await invokeAsyncElement(comingUpElement);
    const row = elementChildren(list)[0];
    const dateAndCapacity = elementChildren(row)[1];

    expect(Children.toArray(propsOf<{ children: ReactNode }>(dateAndCapacity).children).join(""))
      .toBe("Sep 3 · 0/10");
  });

  it("starts the Students roster read before unresolved query state finishes", async () => {
    let resolveSearch!: (value: Record<string, string>) => void;
    const searchParams = new Promise<Record<string, string>>((resolve) => { resolveSearch = resolve; });
    adminState.getCachedRoster.mockResolvedValue([
      { email: "student@students.esuhsd.org", name: "Student", totalHours: 0, gradeLevel: 12 },
      { email: "advisor@esuhsd.org", name: "Advisor", totalHours: 1, gradeLevel: null },
    ]);
    const root = AdminStudentsPage({ searchParams });
    const suspense = elementChildren(root)[1];
    const contentElement = propsOf<{ children: ReactElement }>(suspense).children;

    const load = invokeAsyncElement(contentElement);
    expect(adminState.getCachedRoster).toHaveBeenCalledOnce();
    resolveSearch({ filter: "no-hours" });
    const directory = await load;

    expect(propsOf<{ initialFilter: string; students: { email: string }[] }>(directory)).toMatchObject({
      initialFilter: "no-hours",
      students: [{ email: "student@students.esuhsd.org" }],
    });
  });

  it("eagerly starts every independent Triage read during the page render", () => {
    AdminTriagePage();

    expect(adminState.getCachedTriageCards).toHaveBeenCalledOnce();
    expect(adminState.listClubForms).toHaveBeenCalledOnce();
    expect(adminState.listTriageHistory).toHaveBeenCalledOnce();
  });
});
