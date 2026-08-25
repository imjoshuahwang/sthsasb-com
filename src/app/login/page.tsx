import { Container } from "@/components/shell/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginCard } from "./login-card";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  const raw = typeof searchParams.return === "string" ? searchParams.return : "/";
  // Only ever redirect to a path within this app.
  const returnTo = raw.startsWith("/") ? raw : "/";

  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <span className="text-lg font-semibold tracking-tight text-foreground">sthsasb</span>
          <CardTitle className="text-xl">Sign in</CardTitle>
          <CardDescription>Santa Teresa ASB signups &amp; volunteer hours</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <LoginCard returnTo={returnTo} />
          <p className="text-center text-xs text-muted-foreground">
            Use your real full name — this is how your hours are recorded.
          </p>
        </CardContent>
      </Card>
    </Container>
  );
}
