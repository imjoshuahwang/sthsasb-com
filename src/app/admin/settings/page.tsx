import { redirect } from "next/navigation";
import { AlertTriangle, ExternalLink } from "lucide-react";
import { getSession } from "@/lib/auth";
import { canSeeDrive } from "@/lib/auth/permissions";
import { schoolContext } from "@/lib/gatsby/school-context";
import { ADMIN_HOTKEYS } from "@/lib/nav";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ThemeToggle } from "@/components/theme-toggle";
import { PasswordResetCard } from "@/components/admin/password-reset-card";
import { RosterImportPanel } from "@/components/admin/roster-import-panel";

const SETTINGS_TABS = ["appearance", "security", "integrations", "hotkeys", "roster"] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number];

function isSettingsTab(value: string | undefined): value is SettingsTab {
  return !!value && (SETTINGS_TABS as readonly string[]).includes(value);
}

/**
 * Sectioned settings page, modeled loosely on Claude desktop's settings
 * window: a vertical list of sections on the left, one panel of content on
 * the right — not one long scrolling form. Every control here has to be
 * backed by something real; see the "Not yet available" note at the bottom
 * for the three things this page deliberately does NOT pretend to control.
 */
export default async function AdminSettingsPage(props: PageProps<"/admin/settings">) {
  const session = await getSession();
  if (!session?.isStaff) redirect("/login?next=/admin/settings");

  // Only used for the tab's *initial* value — Tabs below stays an
  // uncontrolled component (defaultValue), so this just needs to be right
  // the moment the page renders, e.g. immediately after the
  // /admin/import -> /admin/settings?tab=roster redirect.
  const searchParams = await props.searchParams;
  const rawTab = searchParams.tab;
  const requestedTab = typeof rawTab === "string" ? rawTab : Array.isArray(rawTab) ? rawTab[0] : undefined;
  const defaultTab: SettingsTab = isSettingsTab(requestedTab) ? requestedTab : "appearance";
  const canDrive = canSeeDrive({ session });

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold tracking-tight text-foreground">Settings</h2>
        <p className="text-sm text-muted-foreground">Appearance, account, and integrations for this dashboard.</p>
      </div>

      <Tabs defaultValue={defaultTab} orientation="vertical" className="items-start gap-6 sm:flex-row">
        <TabsList variant="line" className="w-full shrink-0 sm:w-40">
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="hotkeys">Hotkeys</TabsTrigger>
          <TabsTrigger value="roster">Roster</TabsTrigger>
        </TabsList>

        <div className="min-w-0 flex-1">
          <TabsContent value="appearance">
            <Card>
              <CardHeader>
                <CardTitle>Appearance</CardTitle>
                <CardDescription>Applies immediately and persists across reloads.</CardDescription>
              </CardHeader>
              <CardContent>
                <ThemeToggle />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security">
            <Card>
              <CardHeader>
                <CardTitle>Security</CardTitle>
                <CardDescription>
                  {session.isAdmin
                    ? "Reset any account's password from here — no self-serve reset exists yet."
                    : "Admin-only. Sign in as an admin to reset a locked-out account's password."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {session.isAdmin ? (
                  <PasswordResetCard />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    You&apos;re signed in as staff, not admin, so this control isn&apos;t shown —
                    it would only error if it were.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="integrations">
            <Card>
              <CardHeader>
                <CardTitle>Integrations</CardTitle>
                <CardDescription>
                  {/* Gated off, there is no link in the profile menu either, so
                      pointing at one would send someone hunting for something
                      that isn't there. */}
                  {canDrive
                    ? "Also reachable from the profile menu at the bottom of the sidebar — this is the same link, surfaced here so it's discoverable without hunting for it."
                    : "Nothing here is connected to your account today."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {canDrive ? (
                  <div className="flex items-center gap-2 rounded-xl bg-muted/20 p-4 ring-1 ring-foreground/10">
                    <a
                      href={schoolContext.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground hover:underline"
                    >
                      <ExternalLink className="size-4" />
                      STHS Drive
                    </a>
                    {schoolContext.driveUrlMisconfigured && (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                        <AlertTriangle className="size-3.5" />
                        STHS_GOOGLE_DRIVE_URL isn&apos;t set — this links to the generic Drive
                        homepage, not the ASB folder.
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    The STHS Drive holds district paperwork that isn&apos;t a general-staff
                    resource — it&apos;s visible to admins and Exec Board officers only.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="hotkeys">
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

          <TabsContent value="roster">
            <Card>
              <CardHeader>
                <CardTitle>Roster</CardTitle>
                <CardDescription>
                  {session.isAdmin
                    ? "One-time (but safely repeatable) load of the real 26-27 ASB roster and its historical hours into whichever backend is running. Running this again only adds anything new; nothing already on file gets duplicated."
                    : "Admin-only. Sign in as an admin to import the roster."}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {session.isAdmin ? (
                  <RosterImportPanel />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    You&apos;re signed in as staff, not admin, so this control isn&apos;t shown —
                    it would only error if it were.
                  </p>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </div>
      </Tabs>

      <div className="rounded-xl border border-dashed border-border p-4">
        <h3 className="text-sm font-medium text-muted-foreground">Not yet available</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          These need a real data source that doesn&apos;t exist in this app yet, so there&apos;s
          no control for them here rather than one that would just be decorative:
        </p>
        <ul className="mt-2 list-inside list-disc text-xs text-muted-foreground">
          {/* Was: "Gatsby is an embedded Open WebUI iframe we don't control."
              No longer true — the chat is native and this app owns the system
              prompt. The honest reason is now simply that nobody has built the
              control; tone lives in glm.md at the repo root, which is a file
              edit rather than a setting. */}
          <li>AI reply length and tone — Gatsby&apos;s persona lives in <code className="font-mono">glm.md</code> at
            the repo root, edited as prose. There is no per-user override here yet.</li>
          <li>Dashboard structure customization — no drag/drop or layout-config system exists.</li>
          <li>AI spend / token usage — no LLM billing plumbing exists in this codebase.</li>
        </ul>
      </div>
    </div>
  );
}
