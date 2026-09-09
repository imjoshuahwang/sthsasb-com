import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  adminEmails: vi.fn(),
  getCachedPublicBoard: vi.fn(),
  getCachedPublicLeaderboard: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
  db: {
    getAccount: vi.fn(),
    getEventPlanForOpportunity: vi.fn(),
    getOpportunity: vi.fn(),
    getPublicOpportunityDetail: vi.fn(),
    getStudentProfile: vi.fn(),
    listAnnouncements: vi.fn(),
    listMessages: vi.fn(),
    listOpportunities: vi.fn(),
    listSignups: vi.fn(),
    listSignupsForStudent: vi.fn(),
    listStudentMessages: vi.fn(),
    listStudents: vi.fn(),
  },
}));

vi.mock("@/lib/auth", () => ({
  adminEmails: mocks.adminEmails,
  getSession: mocks.getSession,
}));
vi.mock("@/lib/data", () => ({
  db: mocks.db,
  displayName: (name: string) => name,
}));
vi.mock("@/lib/data/public-cache", () => ({
  getCachedPublicBoard: mocks.getCachedPublicBoard,
  getCachedPublicLeaderboard: mocks.getCachedPublicLeaderboard,
}));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
  redirect: mocks.redirect,
}));
vi.mock("@/components/shell/container", () => ({ Container: "main" }));
vi.mock("@/components/student/leaderboard-panel", () => ({
  BoardTabs: "div",
  ClassStandings: "div",
  LeaderboardStats: "div",
  StaffStats: "div",
  TopEarners: "div",
}));
vi.mock("@/components/cards/opportunity-board", () => ({ OpportunityBoard: "div" }));
vi.mock("@/components/student/opportunity-message-banner", () => ({ OpportunityMessageBanner: "div" }));
vi.mock("@/components/cards/signup-button", () => ({ SignupButton: "div" }));
vi.mock("@/components/cards/opportunity-format", () => ({
  formatOpportunityWhen: vi.fn(() => "when"),
  formatShiftDayTime: vi.fn(() => "shift"),
  spotsLabel: vi.fn(() => "spots"),
}));
vi.mock("@/components/cards/bonus-badge", () => ({ BonusBadge: "div" }));
vi.mock("@/components/ui/badge", () => ({ Badge: "span" }));
vi.mock("@/components/admin/gatsby-manager", () => ({ GatsbyManager: "div" }));
vi.mock("@/components/admin/signups-view", () => ({ SignupsView: "div" }));

import LeaderboardPage from "../(site)/leaderboard/page";
import OpportunityDetailPage from "../(site)/o/[id]/page";
import Home from "../(site)/page";
import { loadGatsbyContentData } from "../admin/gatsby/load";
import { loadSignupsContentData } from "../admin/signups/load";

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function flushMicrotasks() {
  await Promise.resolve();
  await Promise.resolve();
}

function opportunity(id = "opp-1") {
  return {
    id,
    eventId: `event-${id}`,
    title: `Shift ${id}`,
    description: "Help with the event.",
    location: "Room 803",
    category: "Events",
    startsAt: "2099-09-15T22:00:00.000Z",
    endsAt: "2099-09-16T00:00:00.000Z",
    capacity: 10,
    hoursValue: 2,
    bonusHours: 0,
    color: "#123456",
    status: "open" as const,
    createdBy: "advisor@example.com",
    createdAt: "2026-09-01T00:00:00.000Z",
    confirmedCount: 0,
    waitlistCount: 0,
    spotsLeft: 10,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.adminEmails.mockReturnValue(["admin@example.com"]);
  mocks.getCachedPublicBoard.mockResolvedValue({ opportunities: [], eventNames: {} });
  mocks.getCachedPublicLeaderboard.mockResolvedValue({});
  mocks.db.getEventPlanForOpportunity.mockResolvedValue(null);
  mocks.db.getOpportunity.mockResolvedValue(opportunity());
  mocks.db.getPublicOpportunityDetail.mockResolvedValue({ opportunity: opportunity(), event: null, siblings: [opportunity()] });
  mocks.db.getStudentProfile.mockResolvedValue({});
  mocks.db.listAnnouncements.mockResolvedValue([]);
  mocks.db.listMessages.mockResolvedValue([]);
  mocks.db.listOpportunities.mockResolvedValue([]);
  mocks.db.listSignups.mockResolvedValue([]);
  mocks.db.listSignupsForStudent.mockResolvedValue([]);
  mocks.db.listStudentMessages.mockResolvedValue([]);
  mocks.db.listStudents.mockResolvedValue([]);
  mocks.db.getAccount.mockResolvedValue(null);
});

describe("public route scheduling", () => {
  it("starts the leaderboard before auth and starts a roster only for staff", async () => {
    const guestBoard = deferred<Record<string, never>>();
    const guestSession = deferred<null>();
    mocks.getCachedPublicLeaderboard.mockReturnValue(guestBoard.promise);
    mocks.getSession.mockReturnValue(guestSession.promise);

    const guestLoad = LeaderboardPage({ searchParams: Promise.resolve({ side: "teachers" }) } as never);
    await flushMicrotasks();
    expect(mocks.getCachedPublicLeaderboard).toHaveBeenCalledOnce();
    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(mocks.db.listStudents).not.toHaveBeenCalled();
    guestSession.resolve(null);
    guestBoard.resolve({});
    await guestLoad;
    expect(mocks.db.listStudents).not.toHaveBeenCalled();

    vi.clearAllMocks();
    const staffBoard = deferred<Record<string, never>>();
    const staffSession = deferred<{ email: string; isStaff: boolean }>();
    const roster = deferred<never[]>();
    mocks.getCachedPublicLeaderboard.mockReturnValue(staffBoard.promise);
    mocks.getSession.mockReturnValue(staffSession.promise);
    mocks.db.listStudents.mockReturnValue(roster.promise);

    const staffLoad = LeaderboardPage({ searchParams: Promise.resolve({ side: "teachers" }) } as never);
    await flushMicrotasks();
    expect(mocks.db.listStudents).not.toHaveBeenCalled();
    staffSession.resolve({ email: "admin@example.com", isStaff: true });
    await flushMicrotasks();
    expect(mocks.db.listStudents).toHaveBeenCalledOnce();
    roster.resolve([]);
    staffBoard.resolve({ staff: { top: [] } } as never);
    await staffLoad;
  });

  it("starts the public detail read before auth, then gates the student's signup read", async () => {
    const guestDetail = deferred<{ opportunity: ReturnType<typeof opportunity>; event: null; siblings: ReturnType<typeof opportunity>[] }>();
    const guestSession = deferred<null>();
    mocks.db.getPublicOpportunityDetail.mockReturnValue(guestDetail.promise);
    mocks.getSession.mockReturnValue(guestSession.promise);

    const guestLoad = OpportunityDetailPage({ params: Promise.resolve({ id: "opp-1" }) } as never);
    await flushMicrotasks();
    expect(mocks.db.getPublicOpportunityDetail).toHaveBeenCalledWith("opp-1");
    expect(mocks.db.getEventPlanForOpportunity).not.toHaveBeenCalled();
    expect(mocks.db.listSignupsForStudent).not.toHaveBeenCalled();
    guestSession.resolve(null);
    guestDetail.resolve({ opportunity: opportunity(), event: null, siblings: [opportunity()] });
    await guestLoad;

    vi.clearAllMocks();
    const memberDetail = deferred<{ opportunity: ReturnType<typeof opportunity>; event: null; siblings: ReturnType<typeof opportunity>[] }>();
    const memberSession = deferred<{ email: string; role: string }>();
    mocks.db.getPublicOpportunityDetail.mockReturnValue(memberDetail.promise);
    mocks.getSession.mockReturnValue(memberSession.promise);
    mocks.db.listSignupsForStudent.mockResolvedValue([]);

    const memberLoad = OpportunityDetailPage({ params: Promise.resolve({ id: "opp-1" }) } as never);
    await flushMicrotasks();
    expect(mocks.db.listSignupsForStudent).not.toHaveBeenCalled();
    memberSession.resolve({ email: "student@example.com", role: "student" });
    await flushMicrotasks();
    expect(mocks.db.listSignupsForStudent).toHaveBeenCalledWith("student@example.com");
    memberDetail.resolve({ opportunity: opportunity(), event: null, siblings: [opportunity()] });
    await memberLoad;
  });

  it("overlaps all student-specific home reads with the already-started board", async () => {
    const board = deferred<{ opportunities: never[]; eventNames: Record<string, string> }>();
    const session = deferred<{ email: string; role: "student"; profileComplete: true }>();
    mocks.getCachedPublicBoard.mockReturnValue(board.promise);
    mocks.getSession.mockReturnValue(session.promise);

    const load = Home();
    expect(mocks.getCachedPublicBoard).toHaveBeenCalledOnce();
    expect(mocks.db.listSignupsForStudent).not.toHaveBeenCalled();
    session.resolve({ email: "student@example.com", role: "student", profileComplete: true });
    await flushMicrotasks();
    expect(mocks.db.listSignupsForStudent).toHaveBeenCalledWith("student@example.com");
    expect(mocks.db.listStudentMessages).toHaveBeenCalledWith("student@example.com");
    expect(mocks.db.listAnnouncements).toHaveBeenCalledWith({ activeOnly: true });
    board.resolve({ opportunities: [], eventNames: {} });
    await load;
  });

  it("redirects an incomplete student before starting student board reads", async () => {
    mocks.getSession.mockResolvedValue({
      email: "student@example.com",
      role: "student",
      profileComplete: false,
    });
    mocks.redirect.mockImplementation(() => {
      throw new Error("redirect:/welcome");
    });

    await expect(Home()).rejects.toThrow("redirect:/welcome");
    expect(mocks.getCachedPublicBoard).toHaveBeenCalledOnce();
    expect(mocks.db.getStudentProfile).not.toHaveBeenCalled();
    expect(mocks.db.listSignupsForStudent).not.toHaveBeenCalled();
  });

  it("keeps guest home loads free of student-specific reads", async () => {
    mocks.getSession.mockResolvedValue(null);

    await Home();

    expect(mocks.db.listSignupsForStudent).not.toHaveBeenCalled();
    expect(mocks.db.listStudentMessages).not.toHaveBeenCalled();
    expect(mocks.db.listAnnouncements).not.toHaveBeenCalled();
  });
});

describe("admin route scheduling", () => {
  it("loads Gatsby inputs together and preserves both advisor-name fallbacks", async () => {
    const messages = deferred<never[]>();
    const session = deferred<{ email: string }>();
    const account = deferred<{ name: string }>();
    mocks.db.listMessages.mockReturnValue(messages.promise);
    mocks.getSession.mockReturnValue(session.promise);
    mocks.db.getAccount.mockReturnValue(account.promise);

    const load = loadGatsbyContentData();
    expect(mocks.db.listMessages).toHaveBeenCalledOnce();
    expect(mocks.getSession).toHaveBeenCalledOnce();
    expect(mocks.db.getAccount).toHaveBeenCalledWith("admin@example.com");
    messages.resolve([]);
    session.resolve({ email: "admin@example.com" });
    account.resolve({ name: "Principal Admin" });
    const primaryViewer = await load;
    expect(primaryViewer.advisorName).toBe("Team notes");

    vi.clearAllMocks();
    mocks.adminEmails.mockReturnValue([]);
    mocks.db.listMessages.mockResolvedValue([]);
    mocks.getSession.mockResolvedValue(null);
    const noPrimaryAdmin = await loadGatsbyContentData();
    expect(mocks.db.getAccount).not.toHaveBeenCalled();
    expect(noPrimaryAdmin.advisorName).toBe("Advisor");
  });

  it("loads a requested signup roster in parallel with selector data", async () => {
    const opportunities = deferred<ReturnType<typeof opportunity>[]>();
    const roster = deferred<never[]>();
    mocks.db.listOpportunities.mockReturnValue(opportunities.promise);
    mocks.db.listSignups.mockReturnValue(roster.promise);

    const load = loadSignupsContentData("opp-1");
    expect(mocks.db.listOpportunities).toHaveBeenCalledWith({ includeHidden: true });
    expect(mocks.db.listSignups).toHaveBeenCalledWith("opp-1");
    opportunities.resolve([opportunity()]);
    roster.resolve([]);
    const view = await load;
    expect(view.selectedOpportunity?.id).toBe("opp-1");
  });

  it("loads the first roster only after selector data and skips it for an empty list", async () => {
    const opportunities = deferred<ReturnType<typeof opportunity>[]>();
    mocks.db.listOpportunities.mockReturnValue(opportunities.promise);
    mocks.db.listSignups.mockResolvedValue([]);

    const firstLoad = loadSignupsContentData();
    expect(mocks.db.listSignups).not.toHaveBeenCalled();
    opportunities.resolve([opportunity()]);
    await flushMicrotasks();
    expect(mocks.db.listSignups).toHaveBeenCalledWith("opp-1");
    const firstView = await firstLoad;
    expect(firstView.selectedOpportunity?.id).toBe("opp-1");

    vi.clearAllMocks();
    mocks.db.listOpportunities.mockResolvedValue([]);
    const emptyView = await loadSignupsContentData();
    expect(mocks.db.listSignups).not.toHaveBeenCalled();
    expect(emptyView.selectedOpportunity).toBeNull();
    expect(emptyView.roster).toEqual([]);
  });
});
