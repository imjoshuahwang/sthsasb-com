import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { Container } from "@/components/shell/container";
import { AdminTabNav } from "@/components/admin/tab-nav";

/**
 * Gate for every /admin/* route: server-side session check, redirect to
 * /login?next=/admin for anyone who isn't signed in as an admin. Renders the
 * tab nav (Dashboard · Events · Signups · Hours · Roster · Audit) shared by
 * all tabs, with the pending-password-reset count badged on Dashboard so
 * Pham never misses one.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await getSession();
  if (!session?.isAdmin) {
    redirect("/login?next=/admin");
  }

  const pendingResets = await db.listResetRequests("pending");

  return (
    <div className="flex min-h-[calc(100dvh-3.5rem)] flex-col">
      <div className="border-b border-border bg-background">
        <Container className="flex items-center justify-between pt-6 pb-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground">
              Admin
            </h1>
            <p className="text-sm text-muted-foreground">
              Signed in as {session.name} · {session.email}
            </p>
          </div>
        </Container>
        <Container>
          <AdminTabNav pendingResetsCount={pendingResets.length} />
        </Container>
      </div>
      <Container className="flex-1 py-6">{children}</Container>
    </div>
  );
}
