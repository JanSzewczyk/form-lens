"use client";

import { ErrorFallback } from "~/components/layout/error-fallback";

/** Catches errors outside the shell; shell pages have their own boundary in `(shell)/error.tsx`. */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry(): void }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4">
      <ErrorFallback description="An unexpected error has occurred." error={error} onRetry={retry} />
    </div>
  );
}
