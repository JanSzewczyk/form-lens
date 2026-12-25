import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import NewDocumentLoading from "./loading";

describe("New document loading state", () => {
  test("is announced as a busy status named Loading new document", () => {
    const html = renderToStaticMarkup(<NewDocumentLoading />);

    expect(html).toContain('role="status"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain('aria-label="Loading new document"');
  });
});
