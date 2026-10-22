"use client";

import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

/** The one warm error screen behind every error.tsx. `retry` is Next 16's refetching reset (node_modules/next/dist/docs error.md). */
export function ErrorScreen({
  error,
  retry,
  homeHref,
  homeLabel,
}: {
  error: Error & { digest?: string };
  retry: () => void;
  homeHref: string;
  homeLabel: string;
}) {
  return (
    <StatusScreen
      title="This page didn’t load."
      reference={error.digest}
      actions={
        <>
          <Button size="sm" onClick={() => retry()}>
            Try again
          </Button>
          {/* A plain anchor is a hard navigation, which clears stale RSC identity after sign-out. */}
          <Button size="sm" variant="outline" nativeButton={false} render={<a href={homeHref} />}>
            {homeLabel}
          </Button>
        </>
      }
    />
  );
}
