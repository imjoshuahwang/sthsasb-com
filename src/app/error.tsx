"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Narrow } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";

/**
 * Without this file a thrown error gives a blank screen in production, and the
 * person it happens to has no way to tell whether they broke something, whether
 * their work was saved, or what to do next. All three of those get answered
 * here in plain language.
 *
 * "Try again" first, because a refetch fixes the common case (a request that
 * lost the network) without losing the page you were on. The prop is `retry`,
 * not the `reset` you may remember — Next 16 renamed it, and `reset` now only
 * clears the error state *without* refetching, which for a server-render
 * failure just throws again. `digest` is the hash
 * Next puts on the server-side error; it is the only handle Mr. Pham can quote
 * to whoever is looking at the logs, so it is on screen rather than in a
 * console nobody opens.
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
    <Narrow className="flex flex-col items-center gap-4 pt-24 text-center">
      <p className="font-mono text-xs uppercase tracking-widest text-[#b45309]">Something broke</p>
      <h1 className="text-xl font-semibold tracking-tight text-foreground">This page didn&rsquo;t load.</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        The failure is on our side, not yours, and nothing you&rsquo;d already saved was lost — hours, signups and
        attendance are all recorded before a page renders. Try it again; if it fails twice, the problem won&rsquo;t fix
        itself and it is worth reporting.
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/dashboard" />}>
          Back to the dashboard
        </Button>
      </div>
      {error.digest ? (
        <p className="mt-2 font-mono text-[11px] text-muted-foreground">
          Reference {error.digest} — quote this if you report it.
        </p>
      ) : null}
    </Narrow>
  );
}
