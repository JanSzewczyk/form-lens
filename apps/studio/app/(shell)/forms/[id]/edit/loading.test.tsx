import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test as it } from "vitest";

import EditFormLoading from "./loading";

describe("Edit form loading state", () => {
  it("is announced as a busy status named Loading form", () => {
    const html = renderToStaticMarkup(<EditFormLoading />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading form"');
  });
});
