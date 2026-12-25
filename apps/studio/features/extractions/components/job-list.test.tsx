import { ApiError, ApiErrorCode, ApiFailure } from "@form-lens/api-client";
import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { type JobListParams, parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobList } from "./job-list";

const FAILURE = new ApiError(ApiErrorCode.UNAVAILABLE, "upstream secret detail", true, {
  failure: ApiFailure.NETWORK
});

type Result = Parameters<typeof JobList>[0]["result"];

function page(count: number, total: number): Result {
  const items = Array.from({ length: count }, (_, index) =>
    getExtractionResponseMock({
      filename: `scan-${index}.pdf`,
      finished_at: null,
      id: `job-${index}`,
      status: "running",
      template_name: "VAT invoice"
    })
  );
  return [null, { items, total }];
}

function render(result: Result, params: Partial<JobListParams> = {}) {
  return renderToStaticMarkup(<JobList forms={[]} params={{ ...parseJobListParams({}), ...params }} result={result} />);
}

describe("JobList", () => {
  test("shows an error with a retry of the same URL and keeps the filters and sort (AC17)", () => {
    const html = render([FAILURE, null], { order: "asc", page: 2, sort: "filename", status: ["failed"] });

    expect(html).toContain('role="alert"');
    expect(html).toContain("The jobs could not be loaded");
    expect(html).not.toContain("upstream secret detail");
    expect(html).toContain('href="/jobs?status=failed&amp;sort=filename&amp;order=asc&amp;page=2"');
    expect(html).toContain('<input type="hidden" name="sort" value="filename"/>');
    expect(html).toMatch(/checked="" value="failed"/);
    expect(html).not.toContain("<table");
  });

  test("keeps the form filter in the error state when the forms could not be listed either (AC17)", () => {
    const templateId = "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11";

    const html = render([FAILURE, null], { templateId });

    expect(html).toContain(`href="/jobs?form=${templateId}"`);
    expect(html).toContain(`<option value="${templateId}" selected="">`);
  });

  test.each<[string, Result]>([
    ["error", [FAILURE, null]],
    ["no match", page(0, 0)],
    ["past the end", page(0, 30)],
    ["table", page(1, 1)]
  ])("offers the given forms in the filter of the %s state", (_state, result) => {
    const html = renderToStaticMarkup(
      <JobList
        forms={[{ id: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11", name: "Purchase order" }]}
        params={{ ...parseJobListParams({}), status: ["failed"] }}
        result={result}
      />
    );

    expect(html).toContain(">Purchase order</option>");
  });

  test("keeps the active filters in the no-match form and clears both of them (AC16)", () => {
    const html = render(page(0, 0), {
      sort: "filename",
      status: ["failed"],
      templateId: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11"
    });

    expect(html).toMatch(/checked="" value="failed"/);
    expect(html).toMatch(/href="\/jobs\?sort=filename"[^>]*>Show all jobs/);
  });

  test("shows the empty state with a way to upload when there are no jobs (AC16)", () => {
    const html = render(page(0, 0));

    expect(html).toContain("No jobs yet");
    expect(html).toContain('href="/documents/new"');
    expect(html).not.toContain("<form");
  });

  test("shows the empty state, not a page past the end, for no jobs on page 3 (AC16)", () => {
    expect(render(page(0, 0), { page: 3 })).toContain("No jobs yet");
  });

  test.each<[string, Partial<JobListParams>]>([
    ["a status", { status: ["failed"] }],
    ["a form", { templateId: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11" }]
  ])("says nothing matches %s filter and offers to clear it (AC16)", (_name, params) => {
    const html = render(page(0, 0), { ...params, order: "asc", sort: "filename" });

    expect(html).toContain("No jobs match the filters");
    expect(html).toMatch(/href="\/jobs\?sort=filename&amp;order=asc"[^>]*>Show all jobs/);
    expect(html).not.toContain("No jobs yet");
  });

  test("offers a way back from a page past the end, keeping the filters", () => {
    const html = render(page(0, 30), { page: 9, status: ["failed"] });

    expect(html).toContain("There are no jobs on this page");
    expect(html).toMatch(/href="\/jobs\?status=failed"[^>]*>Back to the first page/);
    expect(html).not.toContain('aria-label="Pages"');
  });

  test("shows the table with the position of the page (AC1, AC3)", () => {
    const html = render(page(2, 22), { page: 2 });

    expect(html).toContain('href="/jobs/job-0"');
    expect(html).toContain('href="/jobs/job-1"');
    expect(html).toContain("Page 2 of 2 · 22 jobs");
  });
});
