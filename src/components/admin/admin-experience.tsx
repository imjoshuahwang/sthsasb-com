"use client";

import { createContext, useCallback, useContext, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import type { GradeLevel, HoursEntry, OpportunityWithCounts, ResolvedSignup, StudentSummary, TriageCard } from "@/lib/types";

const DEMO_MODE_STORAGE_KEY = "asb_admin_demo_mode";
const WALKTHROUGH_STORAGE_PREFIX = "asb_admin_walkthrough";

type DemoMode = { enabled: boolean; ready: boolean; setEnabled: (enabled: boolean) => void };
const DemoModeContext = createContext<DemoMode | null>(null);

function subscribeToStorage(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

function notifyStorage(key: string) {
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

export function useDemoMode(): DemoMode {
  const context = useContext(DemoModeContext);
  if (!context) throw new Error("useDemoMode must be used inside AdminExperience");
  return context;
}

/** Fake data belongs entirely in this client module. None of these IDs exist
 * in either backend, and demo interactions below deliberately skip actions. */
const DEMO_TIME = "2026-08-30T16:00:00.000Z";

export const DEMO_TRIAGE_CARDS: TriageCard[] = [
  { id: "demo:attendance:maya", kind: "attendance", question: "Was Maya Patel present at Fall Rally setup?", context: "Fri, Aug 28 · Gym", meta: "+2h", yesLabel: "Present", noLabel: "No-show" },
  { id: "demo:staffing:spirit-week", kind: "staffing", question: "Confirm Spirit Week poster crew is unassigned — delegate to Juniors?", context: "Tue, Sep 1 · ASB room", meta: "6 spots", yesLabel: "Delegate to Juniors", noLabel: "Leave it" },
  { id: "demo:club:robotics", kind: "club_review", question: "2 pending club activation files need review — approve?", context: "Robotics Club, Garden Club", meta: null, yesLabel: "Approve all", noLabel: "Defer" },
  { id: "demo:hours:liam", kind: "hours_request", question: "Approve Liam Chen's 3h campus cleanup request?", context: "Signed by Ms. Rivera", meta: "+3h", yesLabel: "Approve hours", noLabel: "Decline" },
];

type DemoHoursStudent = {
  email: string;
  name: string;
  displayLabel: string;
  gradeLevel: GradeLevel | null;
  isStudent: boolean;
  total: number;
  entries: HoursEntry[];
};

export const DEMO_HOURS_STUDENTS: DemoHoursStudent[] = [
  {
    email: "maya.patel@students.esuhsd.org", name: "Maya Patel", displayLabel: "Maya Patel", gradeLevel: 11, isStudent: true, total: 14.5,
    entries: [{ id: "demo:hour:maya", studentEmail: "maya.patel@students.esuhsd.org", studentName: "Maya Patel", hours: 2.5, source: "attendance", opportunityTitle: "Fall Rally setup", createdBy: "demo", createdAt: DEMO_TIME }],
  },
  {
    email: "liam.chen@students.esuhsd.org", name: "Liam Chen", displayLabel: "Liam Chen", gradeLevel: 10, isStudent: true, total: 9,
    entries: [{ id: "demo:hour:liam", studentEmail: "liam.chen@students.esuhsd.org", studentName: "Liam Chen", hours: 3, source: "admin_manual", note: "Campus cleanup", createdBy: "demo", createdAt: DEMO_TIME }],
  },
  {
    email: "sofia.garcia@students.esuhsd.org", name: "Sofia Garcia", displayLabel: "Sofia Garcia", gradeLevel: 12, isStudent: true, total: 6.5,
    entries: [{ id: "demo:hour:sofia", studentEmail: "sofia.garcia@students.esuhsd.org", studentName: "Sofia Garcia", hours: 1.5, source: "attendance", opportunityTitle: "Welcome table", createdBy: "demo", createdAt: DEMO_TIME }],
  },
  {
    email: "advisor@esuhsd.org", name: "Alex Rivera", displayLabel: "Alex Rivera", gradeLevel: null, isStudent: false, total: 4,
    entries: [{ id: "demo:hour:advisor", studentEmail: "advisor@esuhsd.org", studentName: "Alex Rivera", hours: 4, source: "gatsby", opportunityTitle: "Rally coordination", createdBy: "demo", createdAt: DEMO_TIME }],
  },
];

export const DEMO_STUDENTS: StudentSummary[] = DEMO_HOURS_STUDENTS
  .filter((student) => student.isStudent)
  .map(({ email, name, total, gradeLevel }) => ({ email, name, totalHours: total, gradeLevel }));

export const DEMO_OPPORTUNITIES: OpportunityWithCounts[] = [{
  id: "demo:opportunity:spirit-week", eventId: "demo:event:spirit-week", bonusHours: 0, title: "Spirit Week poster crew", description: "Create and hang the Spirit Week posters.", location: "ASB room", category: "Events", startsAt: "2026-09-01T22:30:00.000Z", endsAt: "2026-09-02T00:30:00.000Z", capacity: 6, hoursValue: 2, color: "#3b82f6", status: "open", createdBy: "demo", createdAt: DEMO_TIME, confirmedCount: 3, waitlistCount: 1, spotsLeft: 3,
}];

export const DEMO_SIGNUPS: ResolvedSignup[] = [
  { id: "demo:signup:maya", opportunityId: "demo:opportunity:spirit-week", studentEmail: "maya.patel@students.esuhsd.org", studentName: "Maya Patel", state: "active", attended: null, wantsReminder: true, createdAt: "2026-08-29T18:00:00.000Z", slot: "confirmed", position: 1 },
  { id: "demo:signup:liam", opportunityId: "demo:opportunity:spirit-week", studentEmail: "liam.chen@students.esuhsd.org", studentName: "Liam Chen", state: "active", attended: null, wantsReminder: true, createdAt: "2026-08-29T18:03:00.000Z", slot: "confirmed", position: 2 },
  { id: "demo:signup:sofia", opportunityId: "demo:opportunity:spirit-week", studentEmail: "sofia.garcia@students.esuhsd.org", studentName: "Sofia Garcia", state: "active", attended: null, wantsReminder: false, createdAt: "2026-08-29T18:06:00.000Z", slot: "confirmed", position: 3 },
  { id: "demo:signup:kevin", opportunityId: "demo:opportunity:spirit-week", studentEmail: "kevin.lee@students.esuhsd.org", studentName: "Kevin Lee", state: "active", attended: null, wantsReminder: true, createdAt: "2026-08-29T18:09:00.000Z", slot: "waitlist", position: 1 },
];

const WALKTHROUGH_STEPS = [
  { href: "/admin", title: "Your dashboard", body: "This is the daily picture: the decision queue, upcoming work, and the latest changes." },
  { href: "/admin/triage", title: "Clear decisions first", body: "Triage groups attendance, staffing, club reviews, and hours requests into one quick queue." },
  { href: "/admin/opportunities", title: "Post the work", body: "Create, edit, and publish opportunities here. Students only see the ones you open." },
  { href: "/admin/hours", title: "Keep hours accurate", body: "Review student and staff ledgers separately, then make a documented adjustment when needed." },
  { href: "/admin/calendar", title: "See the calendar", body: "Use the calendar to spot overlaps and make sure the week is covered." },
] as const;

export function AdminExperience({ email, isAdmin, children }: { email: string; isAdmin: boolean; children: React.ReactNode }) {
  const enabled = useSyncExternalStore(
    subscribeToStorage,
    () => window.localStorage.getItem(DEMO_MODE_STORAGE_KEY) === "1",
    () => false,
  );
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);

  const setDemoEnabled = useCallback((next: boolean) => {
    window.localStorage.setItem(DEMO_MODE_STORAGE_KEY, next ? "1" : "0");
    notifyStorage(DEMO_MODE_STORAGE_KEY);
  }, []);

  return (
    <DemoModeContext.Provider value={{ enabled, ready, setEnabled: setDemoEnabled }}>
      {children}
      <AdminWalkthrough email={email} isAdmin={isAdmin} />
    </DemoModeContext.Provider>
  );
}

/** A Settings control rather than a server action: demo mode has no backend
 * representation, so a toggle cannot accidentally write to Supabase. */
export function DemoModeToggle() {
  const { enabled, ready, setEnabled } = useDemoMode();
  return (
    <div className="flex items-center justify-between gap-4">
      <Label htmlFor="demo-mode-toggle" className="flex flex-col gap-1 text-sm font-normal text-foreground">
        <span>Demo mode</span>
        <span className="text-xs text-muted-foreground">Show sample work locally. Nothing is saved or sent.</span>
      </Label>
      <Switch id="demo-mode-toggle" checked={enabled} onCheckedChange={setEnabled} disabled={!ready} aria-label="Toggle demo mode" />
    </div>
  );
}

function AdminWalkthrough({ email, isAdmin }: { email: string; isAdmin: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const storageKey = `${WALKTHROUGH_STORAGE_PREFIX}:${email.trim().toLowerCase()}`;
  const hasSeen = useSyncExternalStore(
    subscribeToStorage,
    () => window.localStorage.getItem(storageKey) === "seen",
    () => true,
  );
  const current = WALKTHROUGH_STEPS[step];
  const open = isAdmin && !hasSeen && pathname === current.href;

  function finish() {
    window.localStorage.setItem(storageKey, "seen");
    notifyStorage(storageKey);
  }

  function next() {
    const nextStep = step + 1;
    if (nextStep >= WALKTHROUGH_STEPS.length) {
      finish();
      return;
    }
    setStep(nextStep);
    router.push(WALKTHROUGH_STEPS[nextStep].href);
  }

  return (
    <Dialog open={open} onOpenChange={(nextOpen) => { if (!nextOpen) finish(); }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <p className="text-xs font-medium uppercase tracking-wide text-primary">Getting started · {step + 1}/{WALKTHROUGH_STEPS.length}</p>
          <DialogTitle>{current.title}</DialogTitle>
          <DialogDescription>{current.body}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="ghost" onClick={finish}>Skip tour</Button>
          <Button onClick={next}>{step + 1 === WALKTHROUGH_STEPS.length ? "Finish" : "Next"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
