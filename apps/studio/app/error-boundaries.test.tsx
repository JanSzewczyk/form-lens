import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const fallback = vi.hoisted(() => vi.fn((_props: { onRetry(): void }) => null));

vi.mock("~/components/layout/error-fallback", () => ({ ErrorFallback: fallback }));

import ShellError from "./(shell)/error";
import RootError from "./error";
import GlobalError from "./global-error";

const boundaries = [
  ["(shell)/error", ShellError],
  ["error", RootError],
  ["global-error", GlobalError]
] as const;

describe("error boundaries", () => {
  beforeEach(() => {
    fallback.mockClear();
  });

  test.each(boundaries)(
    "%s retries with retry, which fetches the segment again, never with reset",
    (_name, Boundary) => {
      const retry = vi.fn();
      const reset = vi.fn();
      const props = { error: new Error("down"), reset, retry };

      renderToStaticMarkup(<Boundary {...props} />);
      fallback.mock.calls[0]?.[0].onRetry();

      expect(retry).toHaveBeenCalledOnce();
      expect(reset).not.toHaveBeenCalled();
    }
  );
});
