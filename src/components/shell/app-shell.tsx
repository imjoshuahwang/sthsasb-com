import { cookies } from "next/headers";
import { Sidebar } from "@/components/shell/sidebar";
import { Container } from "@/components/shell/container";
import { SIDEBAR_COOKIE } from "@/lib/nav";
import { schoolContext } from "@/lib/gatsby/school-context";
import type { SessionUser } from "@/lib/types";

/**
 * The chrome every /admin/* page renders inside: the collapsible Gatsby
 * sidebar plus the same centered content container the rest of the admin
 * pages already assume. Split out of admin/layout.tsx so the session gate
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
  const jar = await cookies();
  const collapsed = jar.get(SIDEBAR_COOKIE)?.value === "1";

  return (
    <div className="flex min-h-dvh">
      <Sidebar
        session={session}
        defaultCollapsed={collapsed}
        driveUrl={schoolContext.driveUrl}
        driveUrlMisconfigured={schoolContext.driveUrlMisconfigured}
      />
      <div className="min-w-0 flex-1">
        <Container className="py-6">{children}</Container>
      </div>
    </div>
  );
}
