import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { ADMIN_HOTKEYS } from "@/lib/nav";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { db } from "@/lib/data";
import { PendingStaffCard } from "@/components/admin/pending-staff-card";
import { PasswordResetCard } from "@/components/admin/password-reset-card";
import { HoursGoalCard } from "@/components/admin/hours-goal-card";
import { GradeBandsCard } from "@/components/admin/grade-bands-card";
import { gradeBandsOf } from "@/lib/data/core/grade-forecast";
import { GradingPeriodsCard } from "@/components/admin/grading-periods-card";
import { gradingPeriodsOf } from "@/lib/data/core/pace-line";
import { AtRiskLeadDaysCard } from "@/components/admin/at-risk-lead-days-card";
import { atRiskLeadDaysOf } from "@/lib/data/core/at-risk";
import { hoursGoalOf } from "@/lib/data/core/school-calendar";
import { RosterUpload } from "./roster-upload";
import { Skeleton } from "@/components/ui/skeleton";

const SETTINGS_TABS = ["security", "approvals", "roster", "hours", "hotkeys"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

function isSettingsTab(value: string | undefined): value is SettingsTab {
  return !!value && (SETTINGS_TABS as readonly string[]).includes(value);
}

/**
 * Sectioned settings page, modeled loosely on Claude desktop's settings
 * window: a vertical list of sections on the left, one panel of content on
 * the right — not one long scrolling form. Every control here has to be
 * backed by something real.
 */
export default function AdminSettingsPage(props: PageProps<"/admin/settings">) {
  return (
    <Suspense fallback={<SettingsFallback />}>
      <SettingsContent {...props} />
    </Suspense>
  );
}

async function SettingsContent(props: PageProps<"/admin/settings">) {
  const session = await getSession();
  if (!session?.isStaff) redirect("/login?next=/admin/settings");

  // Only used for the tab's *initial* value — Tabs below stays an
  // uncontrolled component (defaultValue), so this just needs to be right
  // the moment the page renders.
  const searchParams = await props.searchParams;
  const rawTab = searchParams.tab;
  const requestedTab = typeof rawTab === "string" ? rawTab : Array.isArray(rawTab) ? rawTab[0] : undefined;
  const defaultTab: SettingsTab = isSettingsTab(requestedTab) ? requestedTab : "security";

  const settings = await db.getSettings();
  const hoursGoal = hoursGoalOf(settings);
  const gradeBands = gradeBandsOf(settings);
  const gradingPeriods = gradingPeriodsOf(settings);
  const atRiskLeadDays = atRiskLeadDaysOf(settings);
  const pendingStaff = session.isAdmin ? (await db.listPendingStaff()).map((a) => ({ email: a.email, name: a.name })) : [];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-foreground">Settings</h1>
        <p className="text-sm text-muted-foreground">Account security and keyboard shortcuts for this dashboard.</p>
      </div>

      <Tabs defaultValue={defaultTab} orientation="vertical" className="flex-col items-stretch gap-6 sm:flex-row sm:items-start">
        <TabsList variant="line" className="w-full shrink-0 sm:w-40">
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="roster">Roster</TabsTrigger>
          <TabsTrigger value="hours">Hours</TabsTrigger>
          <TabsTrigger value="hotkeys">Hotkeys</TabsTrigger>
        </TabsList>

        <div className="min-w-0 flex-1">
          <TabsContent value="security" className="t-settings-content">
            <Card>
              <CardHeader>
                <CardTitle>Security</CardTitle>
                <CardDescription>
                  Issue a one-time code for a locked-out student. Read it to them; it works once for 15 minutes.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <PasswordResetCard />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="approvals" className="t-settings-content">
            <Card>
              <CardHeader>
                <CardTitle>Approvals</CardTitle>
                <CardDescription>New staff accounts can&apos;t sign in until an admin approves them.</CardDescription>
              </CardHeader>
              <CardContent>
                {session.isAdmin ? (
                  <PendingStaffCard pending={pendingStaff} />
                ) : (
                  <p className="text-sm text-muted-foreground">Admin-only.</p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="roster" className="t-settings-content">
            <Card>
              <CardHeader>
                <CardTitle>Roster</CardTitle>
              </CardHeader>
              <CardContent>
                <RosterUpload />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="hours" className="t-settings-content flex flex-col gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Hours goal</CardTitle>
                <CardDescription>The semester target students see on the board and My Hours.</CardDescription>
              </CardHeader>
              <CardContent>
                <HoursGoalCard goal={hoursGoal} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Grade bands</CardTitle>
              </CardHeader>
              <CardContent>
                <GradeBandsCard bands={gradeBands} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Grading periods</CardTitle>
              </CardHeader>
              <CardContent>
                <GradingPeriodsCard periods={gradingPeriods} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>At-risk window</CardTitle>
              </CardHeader>
              <CardContent>
                <AtRiskLeadDaysCard days={atRiskLeadDays} />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="hotkeys" className="t-settings-content">
            <Card>
              <CardHeader>
                <CardTitle>Hotkeys</CardTitle>
                <CardDescription>
                  Work from anywhere in the admin dashboard (not just this page). Press the first
                  key, then the second within a second.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="flex flex-col gap-2">
                  {ADMIN_HOTKEYS.map((hotkey) => (
                    <li key={hotkey.keys} className="flex items-center justify-between text-sm">
                      <span className="text-foreground">{hotkey.label}</span>
                      <span className="flex items-center gap-1">
                        {hotkey.keys.split(" ").map((key, i) => (
                          <kbd
                            key={i}
                            className="rounded-md border border-border bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground"
                          >
                            {key}
                          </kbd>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </TabsContent>
        </div>
      </Tabs>
    </div>
  );
}

function SettingsFallback() {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2"><Skeleton className="h-7 w-24" /><Skeleton className="h-4 w-80" /></div>
      <div className="grid gap-6 sm:grid-cols-[10rem_minmax(0,1fr)]"><div className="flex flex-col gap-2"><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /><Skeleton className="h-8 w-full" /></div><Skeleton className="h-52 w-full rounded-xl" /></div>
      <Skeleton className="h-28 w-full rounded-xl" />
    </div>
  );
}
