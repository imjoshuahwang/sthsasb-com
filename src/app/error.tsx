"use client";

import { ErrorScreen } from "@/components/shell/error-screen";

export default function ErrorBoundary({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return <ErrorScreen error={error} retry={retry} homeHref="/" homeLabel="Back to opportunities" />;
}
