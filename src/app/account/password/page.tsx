import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/data";
import { PasswordForm } from "./password-form";

export default async function ChangePasswordPage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/account/password");

  const account = await db.getAccount(session.email);
  const mustChangePassword = account?.mustChangePassword ?? false;

  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <CardTitle className="text-2xl">
            {mustChangePassword ? "Set a new password" : "Change your password"}
          </CardTitle>
          <CardDescription>
            {mustChangePassword
              ? "Mr. Pham gave you a temporary password. Pick a new one to finish signing in."
              : "Choose a new password for your account."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <PasswordForm requireCurrent={!mustChangePassword} />
        </CardContent>
      </Card>
    </Container>
  );
}
