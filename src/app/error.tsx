"use client";

import { useEffect } from "react";
import { Container } from "@/components/shell/container";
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
 * Mr. Pham can quote to whoever is reading the logs, so it goes on screen
 * rather than into a console nobody opens.
 */
export default function ErrorBoundary({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <Container className="flex flex-col items-center gap-4 py-24 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-amber-600 dark:text-amber-400">
        Something broke
      </p>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">
        This page didn&rsquo;t load.
      </h1>
      <p className="max-w-md text-sm text-muted-foreground">
        The failure is on our side, not yours, and nothing you&rsquo;d already saved was lost —
        hours, signups and attendance are all recorded before a page renders. Try it again; if it
        fails twice, the problem won&rsquo;t fix itself and it is worth reporting.
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" onClick={() => retry()}>
          Try again
        </Button>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a hard navigation clears stale RSC identity after sign-out */}
        <Button size="sm" variant="outline" nativeButton={false} render={<a href="/" />}>
          Back to opportunities
        </Button>
      </div>
      {error.digest ? (
        <p className="mt-2 font-mono text-[11px] text-muted-foreground">
          Reference {error.digest} — quote this if you report it.
        </p>
      ) : null}
    </Container>
  );
}
