import { getListExtractionsMockHandler, getListExtractionsResponseMock } from "@form-lens/api-client/mocks/extractions";
import { getExtractionResponseMock, getTemplateResponseMock } from "@form-lens/api-client/mocks/model";
import { getListTemplatesMockHandler, getListTemplatesResponseMock } from "@form-lens/api-client/mocks/templates";
import type { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import type * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { JobList } from "~/features/extractions/components/job-list";
import { JobListRefresher } from "~/features/extractions/components/job-list-refresher";
import { log, resetLog } from "~/tests/unit/mock-logger";
import { apiUrl, HttpResponse, http, problem, server } from "~/tests/unit/msw/server";

vi.mock("~/lib/logger", async () => (await import("~/tests/unit/mock-logger")).loggerModule);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import JobsPage, { metadata } from "./page";

type SearchParams = Record<string, string | Array<string> | undefined>;

const KNOWN_FORM = { id: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11", name: "Purchase order" };
const UNKNOWN_FORM_ID = "9b1d2c3e-4f5a-4b6c-8d7e-1a2b3c4d5e6f";

/** The queries the page sent to the list of extractions. */
const jobQueries: Array<URLSearchParams> = [];

/** The paths of the single-form lookups the page sent. */
const formLookups: Array<string> = [];

/** Answers the lookup of one form; without a `name` the API knows no such form. */
function givenFormLookup(answer: { id?: string; name?: string; status?: number } = {}) {
  const { id, name, status = 404 } = answer;
  server.use(
    http.get(apiUrl("/v1/templates/:id"), ({ request }) => {
      formLookups.push(new URL(request.url).pathname);
      return name ? HttpResponse.json(getTemplateResponseMock({ id, name })) : problem(status);
    })
  );
}

/** One listed form; any other one does not exist. */
function givenForms() {
  givenFormLookup();
  server.use(
    getListTemplatesMockHandler(
      getListTemplatesResponseMock({
        items: [getTemplateResponseMock(KNOWN_FORM)],
        limit: 100,
        offset: 0,
        total: 1
      })
    )
  );
}

function givenJobs(items: Array<ExtractionResponse>, total = items.length) {
  server.use(
    getListExtractionsMockHandler(({ request }) => {
      jobQueries.push(new URL(request.url).searchParams);
      return getListExtractionsResponseMock({ items, limit: 20, offset: 0, total });
    })
  );
}

function renderPage(searchParams: SearchParams = {}) {
  return JobsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) });
}

async function renderHtml(searchParams: SearchParams = {}) {
  return renderToStaticMarkup(await renderPage(searchParams));
}

/** The text of every cell of every body row. */
function rowsOf(html: string) {
  const body = /<tbody[^>]*>(.*?)<\/tbody>/.exec(html)?.[1] ?? "";
  return [...body.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map(([, row = ""]) =>
    [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, cell = ""]) => cell.split(/<[^>]*>/).join(""))
  );
}

beforeEach(() => {
  resetLog();
  jobQueries.length = 0;
  formLookups.length = 0;
});

describe("JobsPage rows", () => {
  test("shows each job with its data in the order of the API and asks for the newest first (AC1)", async () => {
    givenForms();
    givenJobs([
      getExtractionResponseMock({
        created_at: "2026-03-10T08:15:00Z",
        filename: "older.pdf",
        finished_at: "2026-03-10T08:20:00Z",
        status: "completed",
        template_name: "VAT invoice"
      }),
      getExtractionResponseMock({
        created_at: "2026-03-12T09:30:00Z",
        filename: "newer.pdf",
        finished_at: null,
        status: "running",
        template_name: "Lease"
      })
    ]);

    const html = await renderHtml();

    expect(rowsOf(html)).toEqual([
      ["older.pdf", "VAT invoice", "Completed", "10 Mar 2026, 08:15", "10 Mar 2026, 08:20"],
      ["newer.pdf", "Lease", "In progress", "12 Mar 2026, 09:30", "—Not finished"]
    ]);
    expect(Object.fromEntries(jobQueries[0] ?? [])).toEqual({
      limit: "20",
      offset: "0",
      order: "desc",
      sort: "created_at"
    });
    expect(log.warn).not.toHaveBeenCalled();
  });

  test("has one level-1 heading and the title Jobs", async () => {
    givenForms();
    givenJobs([]);

    const html = await renderHtml();

    expect([...html.matchAll(/<h1[^>]*>([^<]*)<\/h1>/g)].map(([, text]) => text)).toEqual(["Jobs"]);
    expect(metadata.title).toBe("Jobs");
  });
});

describe("JobsPage URL", () => {
  test("shows the page of the URL with its position and links, the same after a reload (AC3)", async () => {
    givenForms();
    givenJobs([getExtractionResponseMock({ filename: "scan-21.pdf" })], 45);

    const first = await renderHtml({ page: "2" });
    const reloaded = await renderHtml({ page: "2" });

    expect(jobQueries.map((query) => query.get("offset"))).toEqual(["20", "20"]);
    expect(first).toContain("Page 2 of 3 · 45 jobs");
    expect(first).toMatch(/rel="prev"[^>]*href="\/jobs"/);
    expect(first).toMatch(/rel="next"[^>]*href="\/jobs\?page=3"/);
    expect(reloaded).toBe(first);
  });

  test("filters by a form that exists", async () => {
    givenForms();
    givenJobs([]);

    const html = await renderHtml({ form: KNOWN_FORM.id });

    expect(jobQueries[0]?.get("template_id")).toBe(KNOWN_FORM.id);
    expect(html).toContain(`<option value="${KNOWN_FORM.id}" selected="">Purchase order</option>`);
  });

  test("ignores a well-formed id of a form that does not exist, in the request and on the page", async () => {
    givenForms();
    givenJobs([getExtractionResponseMock()], 45);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(jobQueries).toHaveLength(1);
    expect(jobQueries[0]?.has("template_id")).toBe(false);
    expect(html).not.toContain(UNKNOWN_FORM_ID);
    expect(html).not.toContain("Selected form");
    expect(formLookups).toHaveLength(1);
  });
});

describe("JobsPage form outside the options", () => {
  test("filters by a form that exists and shows its name in the select", async () => {
    givenForms();
    givenFormLookup({ id: UNKNOWN_FORM_ID, name: "Newest form" });
    givenJobs([]);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(jobQueries[0]?.get("template_id")).toBe(UNKNOWN_FORM_ID);
    expect(html).toContain(`<option value="${UNKNOWN_FORM_ID}" selected="">Newest form</option>`);
    expect(html).toContain(">Purchase order</option>");
    expect(html).not.toContain("Selected form");
  });

  test("looks up and filters by an upper-case id in the API's lower case", async () => {
    givenForms();
    givenFormLookup({ id: UNKNOWN_FORM_ID, name: "Newest form" });
    givenJobs([]);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID.toUpperCase() });

    expect(formLookups).toEqual([expect.stringContaining(`/v1/templates/${UNKNOWN_FORM_ID}`)]);
    expect(jobQueries[0]?.get("template_id")).toBe(UNKNOWN_FORM_ID);
    expect(html).toContain(`<option value="${UNKNOWN_FORM_ID}" selected="">Newest form</option>`);
  });

  test("takes a listed form with an upper-case id from the options, without a lookup", async () => {
    givenForms();
    givenJobs([]);

    const html = await renderHtml({ form: KNOWN_FORM.id.toUpperCase() });

    expect(jobQueries[0]?.get("template_id")).toBe(KNOWN_FORM.id);
    expect(html.match(/>Purchase order<\/option>/g)).toHaveLength(1);
    expect(formLookups).toEqual([]);
  });

  test.each([[500], [503]])("keeps the filter and warns when the lookup answers %i", async (status) => {
    givenForms();
    givenFormLookup({ status });
    givenJobs([]);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(jobQueries[0]?.get("template_id")).toBe(UNKNOWN_FORM_ID);
    expect(html).toContain(`<option value="${UNKNOWN_FORM_ID}" selected="">Selected form</option>`);
    expect(log.withMetadata).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: status, templateId: UNKNOWN_FORM_ID })
    );
    expect(log.warn).toHaveBeenCalledExactlyOnceWith("Failed to load the selected form");
  });

  test.each([
    ["a network error", () => HttpResponse.error()],
    ["a success that is not a form", () => HttpResponse.json({ unexpected: true })]
  ])("keeps the filter when the lookup gets %s", async (_, respond) => {
    givenForms();
    server.use(http.get(apiUrl("/v1/templates/:id"), respond));
    givenJobs([]);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(jobQueries[0]?.get("template_id")).toBe(UNKNOWN_FORM_ID);
    expect(html).toContain(`<option value="${UNKNOWN_FORM_ID}" selected="">Selected form</option>`);
  });

  test("keeps the looked-up form selected and in Retry when the jobs cannot be loaded", async () => {
    givenForms();
    givenFormLookup({ id: UNKNOWN_FORM_ID, name: "Newest form" });
    server.use(http.get(apiUrl("/v1/extractions"), () => problem(503)));

    const html = await renderHtml({ form: UNKNOWN_FORM_ID, sort: "filename" });

    expect(html).toContain(`<option value="${UNKNOWN_FORM_ID}" selected="">Newest form</option>`);
    expect(html).toContain(`href="/jobs?form=${UNKNOWN_FORM_ID}&amp;sort=filename"`);
  });

  /** A new value gives the filter form a new key, which drops unapplied changes and the focus on its controls. */
  test("keeps the value of the form filter for an upper-case id when a later load cannot list the forms", async () => {
    function selectedValueOf(html: string) {
      return /<option value="([^"]*)" selected="">/.exec(html)?.[1];
    }
    givenForms();
    givenJobs([]);
    const searchParams = { form: KNOWN_FORM.id.toUpperCase() };
    const loaded = await renderHtml(searchParams);
    server.use(http.get(apiUrl("/v1/templates"), () => problem(503)));

    const failed = await renderHtml(searchParams);

    expect(selectedValueOf(failed)).toBe(selectedValueOf(loaded));
  });

  test("looks up no form that is among the options", async () => {
    givenForms();
    givenJobs([]);

    await renderHtml({ form: KNOWN_FORM.id });

    expect(formLookups).toEqual([]);
  });

  test("looks up no form when the options cannot be listed", async () => {
    givenFormLookup();
    server.use(http.get(apiUrl("/v1/templates"), () => problem(500)));
    givenJobs([]);

    await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(formLookups).toEqual([]);
  });
});

describe("JobsPage failures", () => {
  test("keeps the form filter when the forms cannot be listed", async () => {
    server.use(http.get(apiUrl("/v1/templates"), () => problem(500)));
    givenJobs([]);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(jobQueries[0]?.get("template_id")).toBe(UNKNOWN_FORM_ID);
    expect(html).toContain(`<option value="${UNKNOWN_FORM_ID}" selected="">Selected form</option>`);
    expect(html).toContain("No jobs match the filters");
    expect(log.warn).toHaveBeenCalledExactlyOnceWith("Failed to load the form options");
  });

  test("shows the error state with the filters and sort kept in the retry, without the API's text", async () => {
    givenForms();
    server.use(http.get(apiUrl("/v1/extractions"), () => problem(500, { title: "secret-table is gone" })));

    const html = await renderHtml({
      form: KNOWN_FORM.id,
      order: "asc",
      page: "2",
      sort: "filename",
      status: "failed"
    });

    expect(html).toContain("The jobs could not be loaded");
    expect(html).toContain(
      `href="/jobs?status=failed&amp;form=${KNOWN_FORM.id}&amp;sort=filename&amp;order=asc&amp;page=2"`
    );
    expect(html).not.toContain("secret-table");
    expect(log.withMetadata).toHaveBeenCalledWith(expect.objectContaining({ page: 2, statusCode: 500 }));
    expect(log.warn).toHaveBeenCalledExactlyOnceWith("Failed to load the jobs");
  });
});

/** The query of the link with `rel`, in the shape the page receives it. */
function searchParamsOfLink(html: string, rel: "prev" | "next"): SearchParams {
  const link = new RegExp(`<a[^>]*rel="${rel}"[^>]*>`).exec(html)?.[0] ?? "";
  const href = /href="([^"]*)"/.exec(link)?.[1]?.replaceAll("&amp;", "&") ?? "";
  const query = new URL(href, "http://studio.test").searchParams;
  return Object.fromEntries([...query.keys()].map((key) => [key, query.getAll(key)]));
}

describe("JobsPage paging", () => {
  test("changes the rows with next and previous and keeps the filters and sort (AC3)", async () => {
    givenForms();
    server.use(
      getListExtractionsMockHandler(({ request }) => {
        const query = new URL(request.url).searchParams;
        jobQueries.push(query);
        const filename = query.get("offset") === "0" ? "page-one.pdf" : "page-two.pdf";
        return getListExtractionsResponseMock({
          items: [getExtractionResponseMock({ filename })],
          limit: 20,
          offset: Number(query.get("offset")),
          total: 25
        });
      })
    );

    const first = await renderHtml({ form: KNOWN_FORM.id, order: "asc", sort: "filename", status: "failed" });
    const second = await renderHtml(searchParamsOfLink(first, "next"));
    const back = await renderHtml(searchParamsOfLink(second, "prev"));

    expect([first, second, back].map((html) => rowsOf(html)[0]?.[0])).toEqual([
      "page-one.pdf",
      "page-two.pdf",
      "page-one.pdf"
    ]);
    expect(second).toContain("Page 2 of 2 · 25 jobs");
    expect(jobQueries[1]?.toString()).toBe(
      `limit=20&offset=20&order=asc&sort=filename&status=failed&template_id=${KNOWN_FORM.id}`
    );
  });

  test("offers the first page, not an error, for a stale page beyond the last", async () => {
    givenForms();
    givenJobs([], 30);

    const html = await renderHtml({ page: "9", status: "failed" });

    expect(jobQueries[0]?.get("offset")).toBe("160");
    expect(html).toContain("There are no jobs on this page");
    expect(html).toMatch(/href="\/jobs\?status=failed"[^>]*>Back to the first page/);
    expect(html).not.toContain('role="alert"');
  });
});

describe("JobsPage empty states", () => {
  test("says there are no jobs yet and offers an upload (AC16)", async () => {
    givenForms();
    givenJobs([]);

    const html = await renderHtml();

    expect(html).toContain("No jobs yet");
    expect(html).toContain('href="/documents/new"');
    expect(html).not.toContain("No jobs match the filters");
  });

  test("says nothing matches and clears the filters but not the sort (AC16)", async () => {
    givenForms();
    givenJobs([]);

    const html = await renderHtml({ form: KNOWN_FORM.id, sort: "filename", status: "failed" });

    expect(html).toContain("No jobs match the filters");
    expect(html).toMatch(/href="\/jobs\?sort=filename"[^>]*>Show all jobs/);
    expect(html).not.toContain("No jobs yet");
  });

  test("counts an unknown form as no filter when there are no jobs", async () => {
    givenForms();
    givenJobs([]);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID });

    expect(html).toContain("No jobs yet");
    expect(html).not.toContain("No jobs match the filters");
  });
});

describe("JobsPage unusual URLs", () => {
  test("uses the defaults for unknown sort, order, status and form values", async () => {
    givenForms();
    givenJobs([getExtractionResponseMock({ filename: "scan.pdf" })]);

    const html = await renderHtml({ form: "not-an-id", order: "sideways", page: "-3", sort: "size", status: "done" });

    expect(jobQueries[0]?.toString()).toBe("limit=20&offset=0&order=desc&sort=created_at");
    expect(rowsOf(html)[0]?.[0]).toBe("scan.pdf");
  });

  test("sends every repeated status and the first of the other repeated values", async () => {
    givenForms();
    givenJobs([], 0);

    await renderHtml({
      form: [KNOWN_FORM.id, UNKNOWN_FORM_ID],
      order: ["asc", "desc"],
      page: ["2", "5"],
      sort: ["status", "filename"],
      status: ["failed", "running", "failed"]
    });

    const query = jobQueries[0] ?? new URLSearchParams();
    expect(query.getAll("status").toSorted()).toEqual(["failed", "running"]);
    expect(query.getAll("template_id")).toEqual([KNOWN_FORM.id]);
    expect([query.get("sort"), query.get("order"), query.get("offset")]).toEqual(["status", "asc", "20"]);
  });

  test("leaves an unknown form out of the pager links", async () => {
    givenForms();
    givenJobs([getExtractionResponseMock()], 45);

    const html = await renderHtml({ form: UNKNOWN_FORM_ID, page: "2", status: "failed" });

    expect(html).toMatch(/rel="prev"[^>]*href="\/jobs\?status=failed"/);
    expect(html).toMatch(/rel="next"[^>]*href="\/jobs\?status=failed&amp;page=3"/);
  });

  test("shows the error state with both warnings when the forms and the jobs fail (AC17)", async () => {
    server.use(
      http.get(apiUrl("/v1/templates"), () => problem(500)),
      http.get(apiUrl("/v1/extractions"), () => problem(503))
    );

    const html = await renderHtml({ sort: "filename", status: "failed" });

    expect(html).toContain("The jobs could not be loaded");
    expect(html).toMatch(/href="\/jobs\?status=failed&amp;sort=filename"[^>]*>Retry/);
    expect(vi.mocked(log.warn).mock.calls).toEqual([["Failed to load the form options"], ["Failed to load the jobs"]]);
  });
});

type PageChildren = React.ReactElement<{ children: Array<React.ReactElement> }>;

/** The page's list and refresher, at the positions they are rendered in. */
async function listAndRefresher(searchParams: SearchParams) {
  const page = (await renderPage(searchParams)) as PageChildren;
  const [, list, refresher] = page.props.children;
  return { list, refresher: refresher as React.ReactElement<React.ComponentProps<typeof JobListRefresher>> };
}

describe("JobsPage refresher", () => {
  const job = getExtractionResponseMock({
    filename: "scan.pdf",
    id: "5c2e8f14-7b3a-4d19-9f60-2a8c1e4b7d93",
    status: "pending"
  });
  const refreshed = [{ filename: "scan.pdf", id: job.id, status: "pending" }];

  test.each<[string, SearchParams, Array<ExtractionResponse>, number, typeof refreshed]>([
    ["list", {}, [job], 1, refreshed],
    ["empty", {}, [], 0, []],
    ["filtered-empty", { status: "failed" }, [], 0, []]
  ])("stays beside the list in the %s state", async (_state, searchParams, items, total, jobs) => {
    givenForms();
    givenJobs(items, total);

    const { list, refresher } = await listAndRefresher(searchParams);

    expect(list?.type).toBe(JobList);
    expect(refresher.type).toBe(JobListRefresher);
    expect(refresher.props.jobs).toEqual(jobs);
    /** A failed load also gives the refresher no jobs, so rule that state out. */
    expect(log.warn).not.toHaveBeenCalled();
  });

  test("stays beside the list in the error state, with no jobs to refresh", async () => {
    givenForms();
    server.use(http.get(apiUrl("/v1/extractions"), () => problem(503)));

    const { list, refresher } = await listAndRefresher({});

    expect(list?.type).toBe(JobList);
    expect(refresher.type).toBe(JobListRefresher);
    expect(refresher.props.jobs).toEqual([]);
    expect(refresher.props.isLoadFailed).toBe(true);
  });

  test.each<[string, SearchParams, { lookupStatus?: number; hasOptions?: boolean }, boolean]>([
    ["no form filter", {}, {}, false],
    ["a listed form", { form: KNOWN_FORM.id }, {}, false],
    ["an unknown form", { form: UNKNOWN_FORM_ID }, { lookupStatus: 404 }, false],
    ["a failed lookup", { form: UNKNOWN_FORM_ID }, { lookupStatus: 503 }, true],
    ["unlisted options", { form: KNOWN_FORM.id }, { hasOptions: false }, true],
    ["unlisted options without a form filter", {}, { hasOptions: false }, false]
  ])("tells the refresher whether the form filter is unverified with %s", async (_, searchParams, api, expected) => {
    const { lookupStatus = 404, hasOptions = true } = api;
    givenForms();
    givenFormLookup({ status: lookupStatus });
    if (!hasOptions) {
      server.use(http.get(apiUrl("/v1/templates"), () => problem(503)));
    }
    givenJobs([]);

    const { refresher } = await listAndRefresher(searchParams);

    expect(refresher.props.isFilterUnverified).toBe(expected);
  });

  test("tells an empty list from a failed load", async () => {
    givenForms();
    givenJobs([]);

    const { refresher } = await listAndRefresher({});

    expect(refresher.props.isLoadFailed).toBe(false);
  });

  test.each<[string, SearchParams]>([
    ["page", { page: "2" }],
    ["sort", { sort: "filename" }],
    ["order", { order: "asc" }],
    ["status", { status: "failed" }],
    ["form", { form: KNOWN_FORM.id }]
  ])("gives another view key for another %s", async (_param, searchParams) => {
    givenForms();
    givenJobs([job], 45);

    const plain = await listAndRefresher({});
    const changed = await listAndRefresher(searchParams);
    const again = await listAndRefresher(searchParams);

    expect(changed.refresher.props.viewKey).not.toBe(plain.refresher.props.viewKey);
    expect(again.refresher.props.viewKey).toBe(changed.refresher.props.viewKey);
  });

  test("keeps the view key of a URL whether or not the forms can be listed", async () => {
    givenForms();
    givenJobs([job]);
    const listed = await listAndRefresher({ form: UNKNOWN_FORM_ID });
    server.use(http.get(apiUrl("/v1/templates"), () => problem(500)));

    const unlisted = await listAndRefresher({ form: UNKNOWN_FORM_ID });

    expect(unlisted.refresher.props.viewKey).toBe(listed.refresher.props.viewKey);
  });
});
