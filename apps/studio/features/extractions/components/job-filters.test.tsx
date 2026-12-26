import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { type JobListParams, parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobFilters } from "./job-filters";

const FORMS = [{ id: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11", name: "VAT invoice" }];
const OTHER_ID = "8b1d2c3e-4f50-4a6b-8c7d-9e0f1a2b3c4d";

function render(params: Partial<JobListParams> = {}) {
  return renderToStaticMarkup(<JobFilters forms={FORMS} params={{ ...parseJobListParams({}), ...params }} />);
}

function tags(html: string, pattern: RegExp): Array<string> {
  return html.match(pattern) ?? [];
}

describe("JobFilters", () => {
  test("is a GET form for /jobs that carries the sort and never the page (AC7)", () => {
    const html = render({ order: "asc", page: 3, sort: "filename" });

    expect(html).toContain('action="/jobs"');
    expect(html).toContain('method="get"');
    expect(html).toContain('<input type="hidden" name="sort" value="filename"/>');
    expect(html).toContain('<input type="hidden" name="order" value="asc"/>');
    expect(html).not.toContain('name="page"');
  });

  test("offers every status and checks the ones in the URL", () => {
    const html = render({ status: [ExtractionStatus.enum.failed] });

    const boxes = tags(html, /<input[^>]*name="status"[^>]*>/g);
    expect(boxes).toHaveLength(ExtractionStatus.options.length);
    expect(boxes.filter((box) => box.includes("checked"))).toEqual([expect.stringContaining('value="failed"')]);
  });

  test("selects the form from the URL", () => {
    const html = render({ templateId: FORMS[0]?.id ?? "" });

    expect(html).toContain(`<option value="${FORMS[0]?.id}" selected="">VAT invoice</option>`);
    expect(html).not.toContain("Selected form");
  });

  test("keeps a form that is not listed as the selected option", () => {
    const html = render({ templateId: OTHER_ID });

    expect(html).toContain(`<option value="${OTHER_ID}" selected="">Selected form</option>`);
  });

  test("clears only the filters, keeps the sort and returns to page 1 (AC7)", () => {
    const html = render({
      order: "asc",
      page: 3,
      sort: "filename",
      status: [ExtractionStatus.enum.failed],
      templateId: OTHER_ID
    });

    expect(html).toContain('href="/jobs?sort=filename&amp;order=asc"');
  });

  test("shows no clear link without filters", () => {
    expect(render({ sort: "filename" })).not.toContain("Clear filters");
  });
});
