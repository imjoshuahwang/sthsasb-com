"use client";

import { StatusScreen } from "@/components/shell/status-screen";
import { Button } from "@/components/ui/button";

/**
 * Ported from the superseded dashboard-overhaul line (8c7b77e), adapted to
 * this line's shell and routes.
 *
 * Without this file a thrown error gives a blank screen in production, and
 * the person it happens to has no way to tell whether they broke something,
 * whether their work was saved, or what to do next. All three get answered
 * here in plain language.
 *
 * "Try again" first, because a refetch fixes the common case (a request that
 * lost the network) without losing the page you were on. The prop is `retry`,
 * not the `reset` you may remember — Next renamed it (stable as of 16.3, see
 * node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/error.md),
 * and `reset` now only clears the error state *without* refetching, which for
 * a server-render failure just throws again.
 *
 * `digest` is the hash Next puts on a server-side error. It is the only handle
 * the ASB advisor can quote to whoever is reading the logs, so it goes on screen
 * rather than into a console nobody opens.
 */
export default function ErrorBoundary({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <StatusScreen
      eyebrow="Something broke"
      title="This page didn&rsquo;t load."
      reference={error.digest}
      actions={
        <>
          <Button size="sm" onClick={() => retry()}>
            Try again
          </Button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a hard navigation clears stale RSC identity after sign-out */}
          <Button size="sm" variant="outline" nativeButton={false} render={<a href="/" />}>
            Back to opportunities
          </Button>
        </>
      }
    >
      The failure is on our side, not yours, and nothing you&rsquo;d already saved was lost. Try it
      again; if it fails twice, the problem won&rsquo;t fix itself and it is worth reporting.
    </StatusScreen>
  );
}
