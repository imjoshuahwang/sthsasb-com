import { cookies } from "next/headers";
import Link from "next/link";
import { Sidebar, SIDEBAR_COOKIE } from "@/components/shell/sidebar";
import { CommandPalette } from "@/components/shell/command-palette";
import { GatsbyPanel } from "@/components/gatsby/gatsby-panel";
import { SignOutButton } from "@/components/student/sign-out-button";
import { Button } from "@/components/ui/button";
import { getSession } from "@/lib/auth";
import { navFor, shortcutsFor } from "@/lib/nav";

/**
 * The one chrome every page renders inside: collapsible left rail, ⌘K palette,
 * Gatsby side panel, and a slim top strip that only carries auth state.
 *
 * Signed-out visitors get the public nav (opportunities, clubs, leaderboard)
 * and no rail on mobile — the marketing-ish surfaces still need to work for
 * someone who followed a link from a text message.
 */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  const role = session?.role ?? "student";
  const items = navFor(role).filter((i) => (session ? true : !i.roles && i.href !== "/dashboard" && i.href !== "/me"));
  const shortcuts = session ? shortcutsFor(role) : [];
  const jar = await cookies();
  const collapsed = jar.get(SIDEBAR_COOKIE)?.value === "1";

  return (
    <div className="flex min-h-dvh">
      <Sidebar items={items} session={session} defaultCollapsed={collapsed} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center justify-end gap-2 border-b border-border bg-background/95 px-4 backdrop-blur pl-14 lg:pl-4">
          <Link
            href="/dashboard"
            className="mr-auto text-sm font-semibold tracking-tight text-foreground lg:hidden"
          >
            Santa Teresa ASB
          </Link>
          {session ? (
            <>
              <span className="hidden text-sm text-muted-foreground sm:inline">{session.name}</span>
              <SignOutButton />
            </>
          ) : (
            <Button size="sm" nativeButton={false} render={<Link href="/login" />}>
              Sign in
            </Button>
          )}
        </header>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <CommandPalette items={items} shortcuts={shortcuts} />
      <GatsbyPanel session={session} />
    </div>
  );
}
