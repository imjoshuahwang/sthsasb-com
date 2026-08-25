import Link from "next/link";
import { CircleCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

export default function ClubFormSuccessPage() {
  return (
    <Container className="flex flex-col items-start gap-6 py-16 sm:py-24">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-primary/10">
            <CircleCheckIcon className="size-5 text-primary" />
          </div>
          <CardTitle>Filed</CardTitle>
          <CardDescription>Your club&apos;s information is on record.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm text-muted-foreground">
          <p>Here&apos;s what happens next:</p>
          <ul className="list-disc pl-5">
            <li>This appears in ASB&apos;s records immediately.</li>
            <li>
              The signed paper packet is still required — bring it to Mr. Pham in Room
              803. Filing this form does not replace it.
            </li>
          </ul>
          <div>
            <Button variant="outline" nativeButton={false} render={<Link href="/clubs" />}>
              Back to Club information
            </Button>
          </div>
        </CardContent>
      </Card>
    </Container>
  );
}
