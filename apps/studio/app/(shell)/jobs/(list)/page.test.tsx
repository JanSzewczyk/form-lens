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
import { apiUrl, http, problem, server } from "~/tests/unit/msw/server";

vi.mock("~/lib/logger", async () => (await import("~/tests/unit/mock-logger")).loggerModule);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import JobsPage, { metadata } from "./page";

type SearchParams = Record<string, string | Array<string> | undefined>;

const KNOWN_FORM = { id: "3f0a6a52-6c1e-4a4b-9c55-0d4f4a3b2c11", name: "Purchase order" };
const UNKNOWN_FORM_ID = "9b1d2c3e-4f5a-4b6c-8d7e-1a2b3c4d5e6f";

/** The queries the page sent to the list of extractions. */
const jobQueries: Array<URLSearchParams> = [];

function givenForms() {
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
    [...row.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, cell = ""]) => cell.replace(/<[^>]+>/g, ""))
  );
}

beforeEach(() => {
  resetLog();
  jobQueries.length = 0;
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
  });
});
