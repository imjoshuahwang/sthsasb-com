import { Container } from "@/components/shell/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginCard } from "./login-card";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  // Both spellings are live: the board links with ?return=, the admin layout
  // and club form redirect with ?next=.
  const raw =
    typeof searchParams.next === "string" ? searchParams.next
    : typeof searchParams.return === "string" ? searchParams.return
    : "/";
  // Only ever redirect to a path within this app.
  const returnTo = raw.startsWith("/") ? raw : "/";

  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <CardTitle className="text-2xl">Santa Teresa ASB</CardTitle>
          <CardDescription>Sign in to sign up for events and track your hours.</CardDescription>
        </CardHeader>
        <CardContent>
          <LoginCard returnTo={returnTo} />
        </CardContent>
      </Card>
    </Container>
  );
}
