import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test as it } from "vitest";

import JobLoading from "./loading";

describe("Job loading state", () => {
  it("is announced as a busy status named Loading job", () => {
    const html = renderToStaticMarkup(<JobLoading />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading job"');
  });
});
