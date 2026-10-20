import { redirect } from "next/navigation";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/data";
import { getSession } from "@/lib/auth";
import { roleHomePath } from "@/lib/auth/redirect";
import { ProfileWizard } from "./profile-wizard";

// Landing spot for a signed-in student whose account has no StudentProfile
// yet (see src/proxy.ts, which redirects here before the student sees
// anything else). Also safe to hit directly: a non-student bounces to their
// own home, and a student who already has a profile bounces to /me instead
// of redoing the wizard.
export default async function WelcomePage() {
  const session = await getSession();
  if (!session) redirect("/login?next=/welcome");
  if (session.role !== "student") redirect(roleHomePath(session.role));

  const profile = await db.getStudentProfile(session.email);
  if (profile) redirect(roleHomePath(session.role));

  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <CardTitle className="text-xl">Finish setting up your profile</CardTitle>
          <p className="text-sm text-muted-foreground">
            A few quick questions before you get to the dashboard.
          </p>
        </CardHeader>
        <CardContent>
          <ProfileWizard />
        </CardContent>
      </Card>
    </Container>
  );
}
