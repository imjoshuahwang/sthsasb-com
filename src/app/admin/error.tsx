"use client";

import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

/** Admin-segment error boundary: keeps the sidebar shell alive around the failure. `retry` is Next 16's refetching reset. */
export default function AdminError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <StatusScreen
      eyebrow="Something broke"
      title="This admin page didn&rsquo;t load."
      reference={error.digest}
      actions={
        <>
          <Button size="sm" onClick={() => retry()}>
            Try again
          </Button>
          <Button size="sm" variant="outline" nativeButton={false} render={<a href="/admin" />}>
            Back to dashboard
          </Button>
        </>
      }
    >
      Nothing you already saved was lost. Try again; if it fails twice, report it with the reference below.
    </StatusScreen>
  );
}
