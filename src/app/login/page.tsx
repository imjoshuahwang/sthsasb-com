import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/auth";
import { safeNextPath, resolveRedirect } from "@/lib/auth/redirect";
import { LoginCard } from "./login-card";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  // `next` is current; `return` is accepted for any link built before the
  // rename (see safeNextPath for the same-origin hardening both share).
  const rawNext =
    (typeof searchParams.next === "string" && searchParams.next) ||
    (typeof searchParams.return === "string" && searchParams.return) ||
    null;
  const next = safeNextPath(rawNext);

  const session = await getSession();
  if (session) redirect(resolveRedirect(next, session.role));

  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <span className="text-lg font-semibold tracking-tight text-foreground">sthsasb</span>
          <CardTitle className="text-xl">Sign in</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Empty string, not "/" — an explicit "/" would override
              role-based redirect for every sign-in with no ?next= at all. */}
          <LoginCard next={next ?? ""} />
        </CardContent>
      </Card>
    </Container>
  );
}
