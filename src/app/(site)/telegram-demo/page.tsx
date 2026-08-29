"use client";

// Isolated review surface for PostSignupModal — no signup flow, no auth,
// just the component held open with sample props. Toggle between the
// confirmed and waitlist copy variants to check both read well.

import * as React from "react";
import { PostSignupModal } from "@/components/telegram/post-signup-modal";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/shell/container";

export default function TelegramDemoPage() {
  const [open, setOpen] = React.useState(true);
  const [variant, setVariant] = React.useState<"confirmed" | "waitlist">("confirmed");

  return (
    <Container className="flex flex-col items-start gap-4 py-16">
      <div>
        <h1 className="font-heading text-xl font-semibold">Telegram post-signup modal</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Demo host for <code>PostSignupModal</code> — sample props only, nothing here talks to
          the real signup flow.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant={variant === "confirmed" ? "default" : "outline"}
          onClick={() => {
            setVariant("confirmed");
            setOpen(true);
          }}
        >
          Confirmed variant
        </Button>
        <Button
          variant={variant === "waitlist" ? "default" : "outline"}
          onClick={() => {
            setVariant("waitlist");
            setOpen(true);
          }}
        >
          Waitlist variant
        </Button>
        <Button variant="ghost" onClick={() => setOpen(true)}>
          Reopen
        </Button>
      </div>

      <PostSignupModal
        open={open}
        onClose={() => setOpen(false)}
        studentName="Alex Tran"
        slotLabel={variant === "waitlist" ? "waitlist #2 for Club Rush Setup" : "Club Rush Setup"}
      />
    </Container>
  );
}
