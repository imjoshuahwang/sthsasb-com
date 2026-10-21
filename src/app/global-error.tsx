"use client";

// Replaces the root layout when it throws, so it brings its own <html>/<body>.
// Prop is `retry` in this Next version (see error.tsx).
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col items-center justify-center gap-4 bg-white p-6 text-center font-sans">
        <h1 className="text-2xl font-semibold">This page didn&rsquo;t load.</h1>
        <p className="max-w-md text-sm">Nothing you already saved was lost. Try again; if it fails twice, report it.</p>
        <button type="button" onClick={() => retry()} className="rounded-md border px-4 py-2 text-sm">
          Try again
        </button>
        {error.digest ? <p className="text-xs">Reference {error.digest}</p> : null}
      </body>
    </html>
  );
}
