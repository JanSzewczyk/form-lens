"use client";

import { ErrorFallback } from "~/components/layout/error-fallback";

/** Replaces the root layout when it fails, so it renders its own `<html>` and `<body>`. */
export default function GlobalError({ error, retry }: { error: Error & { digest?: string }; retry(): void }) {
  return (
    <html lang="en">
      <body>
        <div className="flex min-h-screen flex-col items-center justify-center p-4">
          <ErrorFallback description="A critical error has occurred." error={error} onRetry={retry} />
        </div>
      </body>
    </html>
  );
}
