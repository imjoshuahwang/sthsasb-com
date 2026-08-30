import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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
    <Container className="flex flex-1 items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          {/* login/layout.tsx (sibling-owned) already renders the full
              GatsbyWordmark image above this card, so repeating the image
              here would double the logo on one screen — plain text in the
              existing type style reads as a title, not a second lockup. */}
          <span className="text-lg font-semibold tracking-tight text-foreground">Gatsby</span>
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
