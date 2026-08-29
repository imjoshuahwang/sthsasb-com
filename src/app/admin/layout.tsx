import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { AdminShell } from "@/components/shell/app-shell";

/**
 * Gate for every /admin/* route: server-side session check, redirect to
 * /login?next=/admin for anyone who isn't staff. Staff (any @esuhsd.org
 * address that registered with the invite code) get the whole shell; the
 * super-admin panels inside it are gated separately on session.isAdmin.
 * Renders the Gatsby-branded collapsible sidebar shared by every tab.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await getSession();
  if (!session?.isStaff) {
    redirect("/login?next=/admin");
  }

  return <AdminShell session={session}>{children}</AdminShell>;
}
