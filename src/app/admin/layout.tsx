import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { Container } from "@/components/shell/container";
import { AdminTabNav } from "@/components/admin/tab-nav";

/**
 * Gate for every /admin/* route: server-side session check, redirect to
 * /login?next=/admin for anyone who isn't staff. Staff (any @esuhsd.org
 * address that registered with the invite code) get the whole shell; the
 * super-admin panels inside it are gated separately on session.isAdmin.
 * Renders the tab nav shared by every tab.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await getSession();
  if (!session?.isStaff) {
    redirect("/login?next=/admin");
  }

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
      <div className="border-b border-border bg-background">
        <Container className="flex items-center justify-between gap-4 pt-4">
          <AdminTabNav />
          <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">
            {session.email}
          </span>
        </Container>
      </div>
      <Container className="flex-1 py-6">{children}</Container>
    </div>
  );
}
