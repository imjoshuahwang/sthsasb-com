"use client";

import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

// `retry` (not `reset`) refetches; see node_modules/next/dist/docs error.md.
export default function SiteError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <StatusScreen
      eyebrow="Something broke"
      title="This page didn’t load."
      reference={error.digest}
      actions={<Button size="sm" onClick={() => retry()}>Try again</Button>}
    >
      Your hours and signups are safe. Try again in a moment.
    </StatusScreen>
  );
}
