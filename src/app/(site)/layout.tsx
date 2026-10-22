import { StudentShell } from "@/components/shell/app-shell";
import { getSession } from "@/lib/auth";
import { redirect } from "next/navigation";

/**
 * Layout for every student-facing route (home, /me, /leaderboard, /clubs,
 * /o/[id]) — NOT /login, which moved to its own top-level
 * src/app/login/ so it can render minimal pre-auth chrome instead of this
 * shell (see src/app/login/layout.tsx).
 *
 * Renders the fixed student sidebar (logo, nav list, profile footer)
 * mirroring the admin shell — see src/components/shell/app-shell.tsx +
 * student-sidebar.tsx. This used to render a slim top NavBar instead; that
 * component is gone (killed the last asymmetry between the two shells).
 *
 * This is a route group (parens don't affect the URL path), not a new root
 * layout: the actual root layout (src/app/layout.tsx) still owns
 * <html>/<body> for the whole app, including /admin/* and /login.
 */
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();

  // Staff identities belong in the operational shell. Without this guard,
  // visiting `/` (including via an old bookmark or a fallback link) rendered
  // the advisor's real name/email inside the student navigation.
  if (session?.isStaff) redirect("/admin");

  return (
    <StudentShell session={session}>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">{children}</main>
    </StudentShell>
  );
}
