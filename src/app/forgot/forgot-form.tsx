"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestResetAction } from "./actions";

export function ForgotForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const result = await requestResetAction({ name, email });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <div className="flex flex-col items-center gap-2 py-4 text-center">
        <p className="text-base font-medium text-foreground">Request sent.</p>
        <p className="text-sm text-muted-foreground">
          Mr. Pham will approve this. Check back, or ask him in Room 803.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="forgot-name">Full name</Label>
        <Input
          id="forgot-name"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
          minLength={2}
          className="h-11 text-base"
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="forgot-email">School email</Label>
        <Input
          id="forgot-email"
          type="email"
          inputMode="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="h-11 text-base"
        />
      </div>
      <Button type="submit" size="lg" disabled={submitting} className="mt-1 h-11 text-base">
        {submitting ? "Sending…" : "Request a reset"}
      </Button>
    </form>
  );
}
