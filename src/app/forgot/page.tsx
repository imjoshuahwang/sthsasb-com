import { Container } from "@/components/shell/container";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ForgotForm } from "./forgot-form";

export default function ForgotPage() {
  return (
    <Container className="flex min-h-[calc(100vh-56px)] items-center justify-center py-16">
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center gap-1 text-center">
          <CardTitle className="text-2xl">Forgot your password?</CardTitle>
          <CardDescription>Tell us who you are and Mr. Pham will reset it for you.</CardDescription>
        </CardHeader>
        <CardContent>
          <ForgotForm />
        </CardContent>
      </Card>
    </Container>
  );
}
