import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import type { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import { ExtractionSort } from "@form-lens/api-client/schemas/extraction-sort";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { SortOrder } from "@form-lens/api-client/schemas/sort-order";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { type JobListParams, parseJobListParams } from "~/features/extractions/utils/job-list-params";

import { JobTable } from "./job-table";

const JOB_ID = "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11";

function buildJob(overrides: Partial<ExtractionResponse> = {}): ExtractionResponse {
  return getExtractionResponseMock({
    created_at: "2026-11-18T09:05:00Z",
    filename: "invoice-march.pdf",
    finished_at: "2026-11-19T10:15:00Z",
    id: JOB_ID,
    status: ExtractionStatus.enum.completed,
    template_name: "VAT invoice",
    ...overrides
  });
}

function render(jobs: Array<ExtractionResponse>, params: Partial<JobListParams> = {}) {
  return renderToStaticMarkup(<JobTable jobs={jobs} params={{ ...parseJobListParams({}), ...params }} />);
}

/** The `th` elements, in column order, with their attributes and content. */
function headers(html: string): Array<string> {
  return html.match(/<th[\s>].*?<\/th>/g) ?? [];
}

/** The query of the link in the header of this column. */
function sortQuery(html: string, column: ExtractionSort): URLSearchParams {
  const header = headers(html)[ExtractionSort.options.indexOf(column)] ?? "";
  const href = /href="([^"]*)"/.exec(header)?.[1]?.replaceAll("&amp;", "&") ?? "";
  return new URL(href, "http://studio.test").searchParams;
}

describe("JobTable", () => {
  test("shows one row per job with file name, form, status, submitted and finished, in the given order (AC1)", () => {
    const html = render([buildJob(), buildJob({ filename: "lease.pdf", id: "b-2" })]);

    expect(html.match(/<tr[\s>]/g)).toHaveLength(3);
    expect(headers(html).map((header) => header.split(/<[^>]*>/).join(""))).toEqual([
      "File name",
      "Form",
      "Status",
      "Submitted",
      "Finished"
    ]);
    expect(html).toContain("VAT invoice");
    expect(html).toContain("Completed");
    expect(html).toContain("18 Nov 2026, 09:05");
    expect(html).toContain("19 Nov 2026, 10:15");
    expect(html.indexOf("invoice-march.pdf")).toBeLessThan(html.indexOf("lease.pdf"));
  });

  test("puts each value of a job in its own row and column (AC1)", () => {
    const html = render([
      buildJob(),
      buildJob({
        created_at: "2026-10-02T07:30:00Z",
        filename: "lease.pdf",
        finished_at: "2026-10-03T08:45:00Z",
        id: "b-2",
        status: ExtractionStatus.enum.failed,
        template_name: "Lease agreement"
      })
    ]);

    const cells = (html.match(/<tr[\s>].*?<\/tr>/g) ?? [])
      .slice(1)
      .map((row) => (row.match(/<td[\s>].*?<\/td>/g) ?? []).map((cell) => cell.split(/<[^>]*>/).join("")));
    expect(cells).toEqual([
      ["invoice-march.pdf", "VAT invoice", "Completed", "18 Nov 2026, 09:05", "19 Nov 2026, 10:15"],
      ["lease.pdf", "Lease agreement", "Failed", "2 Oct 2026, 07:30", "3 Oct 2026, 08:45"]
    ]);
  });

  test("marks Submitted as descending on the unsorted URL and links it to ascending (AC1, AC8)", () => {
    const html = render([buildJob()]);

    expect(headers(html)[ExtractionSort.options.indexOf("created_at")]).toContain('aria-sort="descending"');
    expect(html.match(/aria-sort=/g)).toHaveLength(1);
    expect(sortQuery(html, "created_at").get("order")).toBe("asc");
  });

  test("sorts ascending then descending when the header link is followed twice from page 3 (AC8, AC10)", () => {
    function follow(query: URLSearchParams) {
      return parseJobListParams({
        order: query.get("order") ?? undefined,
        page: query.get("page") ?? undefined,
        sort: query.get("sort") ?? undefined,
        status: query.getAll("status")
      });
    }
    const start = render([buildJob()], { page: 3, status: [ExtractionStatus.enum.failed] });

    const first = follow(sortQuery(start, "filename"));
    const second = follow(sortQuery(render([buildJob()], first), "filename"));

    expect(first).toMatchObject({ order: "asc", page: 1, sort: "filename", status: ["failed"] });
    expect(second).toMatchObject({ order: "desc", page: 1, sort: "filename", status: ["failed"] });
  });

  test("links the file name to the job and keeps the full name in a title (AC2)", () => {
    const html = render([buildJob()]);

    const link = new RegExp(`<a[^>]*href="/jobs/${JOB_ID}"[^>]*>`).exec(html)?.[0] ?? "";
    expect(link).toContain('title="invoice-march.pdf"');
    expect(link).toContain("truncate");
  });

  test("shows placeholders for a job with no file name and no finish time (AC19)", () => {
    const html = render([buildJob({ filename: null, finished_at: null })]);

    expect(html).toContain("No file name");
    expect(html).toContain("Not finished");
    expect(html).toContain(`href="/jobs/${JOB_ID}"`);
  });

  test("treats an absent finish time like an empty one (AC19)", () => {
    expect(render([buildJob({ finished_at: undefined })])).toContain("Not finished");
  });

  test.each(ExtractionSort.options)(
    "links the %s header to the ascending sort of that column first (AC8)",
    (column) => {
      const html = render([buildJob()], {
        order: SortOrder.enum.desc,
        sort: column === "status" ? "filename" : "status"
      });

      expect(sortQuery(html, column).get("sort") ?? "created_at").toBe(column);
      expect(sortQuery(html, column).get("order")).toBe("asc");
    }
  );

  test("links an ascending header to the descending order and marks only that column (AC8)", () => {
    const html = render([buildJob()], { order: SortOrder.enum.asc, sort: "filename" });

    expect(headers(html)[0]).toContain('aria-sort="ascending"');
    expect(html.match(/aria-sort=/g)).toHaveLength(1);
    expect(sortQuery(html, "filename").get("sort")).toBe("filename");
    expect(sortQuery(html, "filename").has("order")).toBe(false);
  });

  test("marks a descending column and links it back to ascending (AC8)", () => {
    const html = render([buildJob()], { order: SortOrder.enum.desc, sort: "filename" });

    expect(headers(html)[0]).toContain('aria-sort="descending"');
    expect(sortQuery(html, "filename").get("order")).toBe("asc");
  });

  test("returns to page 1 when the sort changes, keeping the filters (AC10)", () => {
    const html = render([buildJob()], { page: 3, status: [ExtractionStatus.enum.failed] });

    const query = sortQuery(html, "filename");
    expect(query.has("page")).toBe(false);
    expect(query.getAll("status")).toEqual(["failed"]);
  });
});
