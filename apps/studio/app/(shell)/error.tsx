"use client";

import { ErrorFallback } from "~/components/layout/error-fallback";

/** Catches a failed shell page inside the shell layout, so the sidebar, header and API status stay on screen. */
export default function ShellError({ error, retry }: { error: Error & { digest?: string }; retry(): void }) {
  return (
    <ErrorFallback
      description="This page could not be loaded. The FormLens API may be unavailable."
      error={error}
      onRetry={retry}
    />
  );
}
