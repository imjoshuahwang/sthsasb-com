"use client";

import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * Signing out is the one destructive thing in the profile menu, so it reads as
 * destructive by default (red text on a tinted red hover) rather than sitting
 * in the menu looking like one more navigation link. Callers can still pass a
 * quieter variant where the red would be noise.
 */
export function SignOutButton({
  className,
  variant = "destructive",
}: {
  className?: string;
  variant?: "ghost" | "destructive";
}) {
  return (
    <form action="/logout" method="post">
      <Button
        type="submit"
        variant={variant}
        size="sm"
        className={className}
      >
        <LogOut />
        Sign out
      </Button>
    </form>
  );
}
