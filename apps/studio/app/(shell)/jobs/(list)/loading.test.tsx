import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import JobsLoading from "./loading";

describe("Jobs list loading state", () => {
  test("is announced as a busy status named Loading jobs", () => {
    const html = renderToStaticMarkup(<JobsLoading />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading jobs"');
  });
});
