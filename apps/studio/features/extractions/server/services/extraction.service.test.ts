import { ApiFailure } from "@form-lens/api-client";
import {
  getGetExtractionMockHandler,
  getListExtractionsMockHandler,
  getListExtractionsResponseMock
} from "@form-lens/api-client/mocks/extractions";
import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { ExtractionSort } from "@form-lens/api-client/schemas/extraction-sort";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { SortOrder } from "@form-lens/api-client/schemas/sort-order";
import { describe, expect, test, vi } from "vitest";

import { parseJobListParams } from "~/features/extractions/utils/job-list-params";
import { apiUrl, HttpResponse, http, onlyFor, problem, server } from "~/tests/unit/msw/server";

import { getExtraction, isExtractionId, listExtractions } from "./extraction.service";

describe("getExtraction", () => {
  test("returns the extraction of a 200 as the API sent it", async () => {
    const extraction = getExtractionResponseMock();
    server.use(getGetExtractionMockHandler(onlyFor(extraction.id, extraction)));

    await expect(getExtraction(extraction.id)).resolves.toEqual([null, extraction]);
  });

  test("reads a cancelled extraction", async () => {
    const extraction = getExtractionResponseMock({ status: ExtractionStatus.enum.cancelled });
    server.use(getGetExtractionMockHandler(extraction));

    const [, read] = await getExtraction(extraction.id);

    expect(read?.status).toBe(ExtractionStatus.enum.cancelled);
  });

  test("returns a 404, which is also how the API answers an expired result, as not found (AC28)", async () => {
    server.use(http.get(apiUrl("/v1/extractions/:id"), () => problem(404, { title: "Extraction not found" })));

    const [error] = await getExtraction("11111111-1111-4111-8111-111111111111");

    expect(error).toMatchObject({ failure: ApiFailure.HTTP, isNotFound: true });
  });

  test("answers an id that is not a UUID as not found without asking the API", async () => {
    // No handler: a request would fail the test (unhandled request).
    const [error, extraction] = await getExtraction("../templates");

    expect(extraction).toBeNull();
    expect(error).toMatchObject({ failure: ApiFailure.REFUSED, isNotFound: true });
    expect(isExtractionId("../templates")).toBe(false);
  });

  test("returns another status as an HTTP error, not as not found", async () => {
    server.use(http.get(apiUrl("/v1/extractions/:id"), () => problem(503, { title: "Service not ready" })));

    const [error] = await getExtraction("22222222-2222-4222-8222-222222222222");

    expect(error).toMatchObject({ failure: ApiFailure.HTTP, isNotFound: false, status: 503 });
  });

  test("returns an answer of an unexpected shape as a contract error", async () => {
    server.use(http.get(apiUrl("/v1/extractions/:id"), () => HttpResponse.json({ id: 1 })));

    const [error] = await getExtraction("33333333-3333-4333-8333-333333333333");

    expect(error?.failure).toBe(ApiFailure.CONTRACT);
  });

  test("returns an unreachable API as a network error instead of throwing", async () => {
    server.use(http.get(apiUrl("/v1/extractions/:id"), () => HttpResponse.error()));

    const [error] = await getExtraction("44444444-4444-4444-8444-444444444444");

    expect(error?.failure).toBe(ApiFailure.NETWORK);
  });
});

describe("listExtractions", () => {
  const firstPage = {
    order: SortOrder.enum.desc,
    page: 1,
    sort: ExtractionSort.enum.created_at,
    status: [],
    templateId: null
  };

  /** Answers `GET /v1/extractions` with a page and records the query the service sent. */
  function answerWithPage(page: Parameters<typeof getListExtractionsResponseMock>[0]) {
    const queries: Array<URLSearchParams> = [];
    server.use(
      getListExtractionsMockHandler(({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return getListExtractionsResponseMock({ items: [], limit: 20, offset: 0, total: 0, ...page });
      })
    );
    return queries;
  }

  test("returns the items and the total of a 200", async () => {
    const items = [getExtractionResponseMock(), getExtractionResponseMock()];
    answerWithPage({ items, total: 41 });

    const [error, page] = await listExtractions(firstPage);

    expect(error).toBeNull();
    expect(page).toMatchObject({ items, total: 41 });
  });

  test("asks for 20 jobs from the start, sorted, with no filter", async () => {
    const queries = answerWithPage({});

    await listExtractions(firstPage);

    expect(Object.fromEntries(queries[0] ?? [])).toEqual({
      limit: "20",
      offset: "0",
      order: "desc",
      sort: "created_at"
    });
  });

  test("maps page 3 to an offset of two pages (AC3)", async () => {
    const queries = answerWithPage({});

    await listExtractions({ ...firstPage, page: 3 });

    expect(queries[0]?.get("offset")).toBe("40");
  });

  test("sends each status, the form and the sort (AC5, AC6)", async () => {
    const queries = answerWithPage({});
    const templateId = "6f1c1b5e-0f0e-4b1e-9d36-3f0d8f9c2a10";

    await listExtractions({
      ...firstPage,
      order: SortOrder.enum.asc,
      sort: ExtractionSort.enum.filename,
      status: [ExtractionStatus.enum.pending, ExtractionStatus.enum.running],
      templateId
    });

    expect(queries[0]?.getAll("status")).toEqual(["pending", "running"]);
    expect(queries[0]?.get("template_id")).toBe(templateId);
    expect(queries[0]?.get("sort")).toBe("filename");
    expect(queries[0]?.get("order")).toBe("asc");
  });

  test("sends what a page URL names as the query of that page (AC3, AC5, AC6)", async () => {
    const queries = answerWithPage({});
    const templateId = "019a6f3e-8c2b-7d41-9a3e-5b2c1d0e4f6a";

    await listExtractions(
      parseJobListParams({
        form: templateId,
        order: "asc",
        page: "2",
        sort: "finished_at",
        status: ["running", "pending"]
      })
    );

    const query = queries[0];
    expect(query?.getAll("status")).toEqual(["pending", "running"]);
    query?.delete("status");
    expect(Object.fromEntries(query ?? [])).toEqual({
      limit: "20",
      offset: "20",
      order: "asc",
      sort: "finished_at",
      template_id: templateId
    });
  });

  test("returns a page past the last one as an empty page with the total, not as an error", async () => {
    answerWithPage({ items: [], total: 41 });

    const [error, page] = await listExtractions({ ...firstPage, page: 9 });

    expect(error).toBeNull();
    expect(page).toMatchObject({ items: [], total: 41 });
  });

  test.each([[422], [500], [503]])("returns a %i as an HTTP error", async (status) => {
    server.use(http.get(apiUrl("/v1/extractions"), () => problem(status)));

    const [error, page] = await listExtractions(firstPage);

    expect(page).toBeNull();
    expect(error).toMatchObject({ failure: ApiFailure.HTTP, status });
  });

  test("returns an answer of an unexpected shape as a contract error", async () => {
    server.use(http.get(apiUrl("/v1/extractions"), () => HttpResponse.json({ items: null })));

    const [error] = await listExtractions(firstPage);

    expect(error?.failure).toBe(ApiFailure.CONTRACT);
  });

  test("returns an unreachable API as a network error instead of throwing", async () => {
    server.use(http.get(apiUrl("/v1/extractions"), () => HttpResponse.error()));

    const [error] = await listExtractions(firstPage);

    expect(error?.failure).toBe(ApiFailure.NETWORK);
  });

  test("gives the request a 3 s timeout signal", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    answerWithPage({});

    await listExtractions(firstPage);

    expect(timeout).toHaveBeenCalledWith(3000);
  });

  test("returns a stalled API as a timeout once the timeout signal aborts", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new DOMException("timed out", "TimeoutError")));
    answerWithPage({});

    const [error] = await listExtractions(firstPage);

    expect(error?.failure).toBe(ApiFailure.TIMEOUT);
  });
});
