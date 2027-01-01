"use client";

import { Button, Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@szum-tech/design-system";
import * as React from "react";

type ErrorFallbackProps = {
  error: Error & { digest?: string };
  description: string;
  onRetry(): void;
};

/**
 * The content of an error boundary. `onRetry` is the boundary's `retry`, which fetches the segment again; `reset`
 * would only render it again, so a page whose data failed would fail the same way.
 */
export function ErrorFallback({ error, description, onRetry }: ErrorFallbackProps) {
  React.useEffect(() => {
    // biome-ignore lint/suspicious/noConsole: client error boundary logs to the browser console
    console.error("Application error occurred", {
      digest: error.digest,
      message: error.message,
      stack: error.stack
    });
  }, [error]);

  return (
    <Empty className="border" role="alert">
      <EmptyHeader>
        <EmptyTitle className="text-heading-h3!">Something went wrong</EmptyTitle>
        <EmptyDescription className="text-mute">{description}</EmptyDescription>
        {error.digest ? <p className="text-small">Error reference: {error.digest}</p> : null}
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onRetry} type="button">
          Try again
        </Button>
      </EmptyContent>
    </Empty>
  );
}
