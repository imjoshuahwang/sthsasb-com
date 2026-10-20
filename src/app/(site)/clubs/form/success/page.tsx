import Link from "next/link";
import { DAISY_CLUB_PACKET_URL } from "@/lib/daisy";
import { CircleCheckIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/shell/container";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function ClubFormSuccessPage() {
  return (
    <Container className="flex flex-col items-start gap-6 py-12">
      <Card className="w-full max-w-lg">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-primary/10">
            <CircleCheckIcon className="t-success-check size-5 text-primary" data-state="in" />
          </div>
          <CardTitle>Filed</CardTitle>
        </CardHeader>
        <CardContent className="t-reveal-group flex flex-col gap-4 text-sm text-muted-foreground">
          <p>
            Signed paper packet still required — Room 803.{" "}
            <a href={DAISY_CLUB_PACKET_URL} className="text-foreground underline underline-offset-2 hover:no-underline">
              Build it on Daisy
            </a>
            .
          </p>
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
