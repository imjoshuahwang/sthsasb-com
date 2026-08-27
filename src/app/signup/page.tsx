import Link from "next/link";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SignupForm } from "./signup-form";

export default async function SignupPage(props: PageProps<"/signup">) {
  const searchParams = await props.searchParams;
  const raw = typeof searchParams.next === "string" ? searchParams.next : "/me";
  const nextPath = raw.startsWith("/") ? raw : "/me";

  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <CardTitle className="text-2xl">Create your account</CardTitle>
          <CardDescription>For Santa Teresa students — use your school email.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <SignupForm next={nextPath} />
          <p className="text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/login" className="text-primary hover:underline">
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </Container>
  );
}
