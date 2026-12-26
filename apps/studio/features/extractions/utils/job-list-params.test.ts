import { ExtractionSort } from "@form-lens/api-client/schemas/extraction-sort";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { listExtractionsParamsOffsetMax } from "@form-lens/api-client/schemas/list-extractions-params";
import { SortOrder } from "@form-lens/api-client/schemas/sort-order";
import { describe, expect, test } from "vitest";

import { JOB_PAGE_SIZE, type JobListParams, jobListHref, parseJobListParams } from "./job-list-params";

const FORM_ID = "6f1c1b5e-0f0e-4b1e-9d36-3f0d8f9c2a10";
const OTHER_FORM_ID = "019a6f3e-8c2b-7d41-9a3e-5b2c1d0e4f6a";
const { completed, failed, pending, running } = ExtractionStatus.enum;

const DEFAULTS: JobListParams = {
  order: SortOrder.enum.desc,
  page: 1,
  sort: ExtractionSort.enum.created_at,
  status: [],
  templateId: null
};

/** The parameters of a link, in the shape a page receives them. */
function searchParamsOf(href: string): Record<string, string | Array<string>> {
  const query = new URL(href, "http://studio.test").searchParams;
  return Object.fromEntries([...query.keys()].map((key) => [key, query.getAll(key)]));
}

describe("parseJobListParams", () => {
  test("uses the defaults when the URL has no parameter", () => {
    expect(parseJobListParams({})).toEqual(DEFAULTS);
  });

  test("reads the page, the filters and the sort (AC3)", () => {
    const params = parseJobListParams({
      form: FORM_ID,
      order: "asc",
      page: "3",
      sort: "filename",
      status: "failed"
    });

    expect(params).toEqual({
      order: SortOrder.enum.asc,
      page: 3,
      sort: ExtractionSort.enum.filename,
      status: [failed],
      templateId: FORM_ID
    });
  });

  test("keeps every repeated status (AC5)", () => {
    expect(parseJobListParams({ status: ["pending", "running"] }).status).toEqual([pending, running]);
  });

  test("drops unknown and repeated statuses", () => {
    const { status } = parseJobListParams({ status: ["running", "done", "", "PENDING", "running", "completed"] });

    expect(status).toEqual([running, completed]);
  });

  test("reads the form together with the statuses (AC6)", () => {
    const params = parseJobListParams({ form: FORM_ID, status: ["failed", "completed"] });

    expect(params).toMatchObject({ status: [completed, failed], templateId: FORM_ID });
  });

  test("reads an upper-case form id in the lower case of the API's ids", () => {
    expect(parseJobListParams({ form: FORM_ID.toUpperCase() }).templateId).toBe(FORM_ID);
  });

  test("takes the first value of a repeated single-value parameter", () => {
    const params = parseJobListParams({
      form: [FORM_ID, OTHER_FORM_ID],
      order: ["asc", "desc"],
      page: ["2", "5"],
      sort: ["status", "filename"]
    });

    expect(params).toMatchObject({ order: "asc", page: 2, sort: "status", templateId: FORM_ID });
  });

  test.each(["", "not-a-uuid", "../templates", `${FORM_ID}?x=1`])("ignores the form %j", (form) => {
    expect(parseJobListParams({ form }).templateId).toBeNull();
  });

  test.each(["", "size", "CREATED_AT", "toString"])("falls back to the default sort for %j", (sort) => {
    expect(parseJobListParams({ sort }).sort).toBe(ExtractionSort.enum.created_at);
  });

  test.each(["", "ASC", "up"])("falls back to the default order for %j", (order) => {
    expect(parseJobListParams({ order }).order).toBe(SortOrder.enum.desc);
  });

  test.each(["", "0", "-2", "abc", "Infinity", "99999999999999999999"])("falls back to page 1 for %j", (page) => {
    expect(parseJobListParams({ page }).page).toBe(1);
  });

  test("clamps a page to the last one whose offset the API accepts", () => {
    const { page } = parseJobListParams({ page: String(Number.MAX_SAFE_INTEGER) });

    expect((page - 1) * JOB_PAGE_SIZE).toBeLessThanOrEqual(listExtractionsParamsOffsetMax);
    expect(page * JOB_PAGE_SIZE).toBeGreaterThan(listExtractionsParamsOffsetMax);
  });
});

describe("jobListHref", () => {
  const onPageThree: JobListParams = { ...DEFAULTS, page: 3, status: [failed], templateId: FORM_ID };

  test("leaves every default out of the link", () => {
    expect(jobListHref(DEFAULTS, {})).toBe("/jobs");
  });

  test("keeps the filters and the sort in a link to another page (AC3)", () => {
    const params: JobListParams = { ...onPageThree, order: "asc", sort: "filename", status: [pending, running] };

    const href = jobListHref(params, { page: 4 });

    expect(parseJobListParams(searchParamsOf(href))).toEqual({ ...params, page: 4 });
  });

  test("leaves the page out of a link to page 1", () => {
    expect(searchParamsOf(jobListHref(onPageThree, { page: 1 }))).not.toHaveProperty("page");
  });

  test("repeats the status parameter for every status", () => {
    expect(jobListHref(DEFAULTS, { status: [pending, running] })).toBe("/jobs?status=pending&status=running");
  });

  test.each<[string, Partial<JobListParams>]>([
    ["another status", { status: [running, failed] }],
    ["no status", { status: [] }],
    ["another form", { templateId: OTHER_FORM_ID }],
    ["no form", { templateId: null }]
  ])("returns to page 1 from page 3 for a filter link with %s (AC7)", (_case, patch) => {
    const href = jobListHref(onPageThree, patch);

    expect(parseJobListParams(searchParamsOf(href))).toEqual({ ...onPageThree, ...patch, page: 1 });
  });

  test.each<[string, Partial<JobListParams>]>([
    ["another column", { sort: "filename" }],
    ["another direction", { order: "asc" }]
  ])("returns to page 1 from page 3 for a sort link with %s (AC10)", (_case, patch) => {
    const href = jobListHref(onPageThree, patch);

    expect(parseJobListParams(searchParamsOf(href))).toEqual({ ...onPageThree, ...patch, page: 1 });
  });

  test.each<[string, Partial<JobListParams>]>([
    ["the default column", { sort: "created_at" }],
    ["the default direction", { order: "desc" }]
  ])("returns to page 1 from page 3 for a sort link back to %s (AC10)", (_case, patch) => {
    const params: JobListParams = { ...onPageThree, order: "asc", sort: "filename" };

    const href = jobListHref(params, patch);

    expect(parseJobListParams(searchParamsOf(href))).toEqual({ ...params, ...patch, page: 1 });
  });

  test("returns to page 1 for a filter change even when the patch names a page", () => {
    const href = jobListHref(onPageThree, { page: 5, status: [running] });

    expect(searchParamsOf(href)).not.toHaveProperty("page");
  });

  test("keeps the page when the patch repeats the current filters in another order", () => {
    const params: JobListParams = { ...onPageThree, status: [pending, running] };

    const href = jobListHref(params, { status: [running, pending] });

    expect(parseJobListParams(searchParamsOf(href))).toEqual(params);
  });
});
