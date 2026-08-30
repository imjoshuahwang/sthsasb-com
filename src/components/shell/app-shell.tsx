import { cookies } from "next/headers";
import { Sidebar } from "@/components/shell/sidebar";
import { StudentSidebar } from "@/components/shell/student-sidebar";
import { Container } from "@/components/shell/container";
import { STUDENT_SIDEBAR_COOKIE } from "@/lib/nav";
import { schoolContext } from "@/lib/gatsby/school-context";
import { db } from "@/lib/data";
import type { SessionUser } from "@/lib/types";

/**
 * The chrome every /admin/* page renders inside: the fixed Gatsby sidebar
 * plus the same centered content container the rest of the admin pages
 * already assume. Split out of admin/layout.tsx so the session gate
 * (redirect for non-staff) stays the layout's job and this stays "given a
 * signed-in staff session, render the shell."
 */
export async function AdminShell({
  session,
  children,
}: {
  session: SessionUser;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh">
      <Sidebar
        session={session}
        driveUrl={schoolContext.driveUrl}
        driveUrlMisconfigured={schoolContext.driveUrlMisconfigured}
      />
      {/* pt-14 clears the fixed mobile nav trigger (size-9 at top-3, so its
          bottom edge sits at 48px) — below lg that button floats over
          whatever page content starts at the top of the column, otherwise
          clipping straight through a heading. Container's own py-6 still
          applies on top of this once lg:pt-0 removes it, so desktop is
          pixel-identical to before. */}
      <div className="min-w-0 flex-1 pt-14 lg:pt-0">
        <Container className="py-6">{children}</Container>
      </div>
      {/* The Gatsby FAB used to hang here. Unmounted while the assistant is
          parked — see the note in src/lib/nav.ts. The component itself is
          kept at src/components/gatsby/gatsby-fab.tsx; mounting it again is
          a one-line change. */}
    </div>
  );
}

/**
 * The chrome every student-facing (site) route renders inside: the
 * collapsible student sidebar, mirroring AdminShell above. Unlike admin,
 * `session` can be null (several student routes are reachable signed out —
 * see src/app/(site)/page.tsx) so the sidebar's footer degrades to a
 * "Sign in" prompt instead of the profile popover.
 *
 * Deliberately does NOT wrap `children` in its own Container — every (site)
 * page already wraps its own content in one (see src/app/(site)/page.tsx et
 * al.), so this just provides the flex-1 column the sidebar sits beside.
 */
export async function StudentShell({
  session,
  children,
}: {
  session: SessionUser | null;
  children: React.ReactNode;
}) {
  const jar = await cookies();
  const collapsed = jar.get(STUDENT_SIDEBAR_COOKIE)?.value === "1";
  // Only needed for canSeeDrive()'s officerScope check — skip the lookup
  // entirely when signed out rather than passing a session-less email.
  const profile = session ? await db.getStudentProfile(session.email) : null;

  return (
    <div className="flex min-h-dvh">
      <StudentSidebar
        session={session}
        defaultCollapsed={collapsed}
        driveUrl={schoolContext.driveUrl}
        driveUrlMisconfigured={schoolContext.driveUrlMisconfigured}
        profile={profile}
      />
      {/* Same fixed-mobile-trigger clearance as AdminShell above — every
          (site) page supplies its own Container/padding, so this can't be
          folded into one shared component the way the trigger button itself
          is; each shell adds it at the same wrapper level instead. */}
      <div className="min-w-0 flex-1 pt-14 lg:pt-0">{children}</div>
    </div>
  );
}
