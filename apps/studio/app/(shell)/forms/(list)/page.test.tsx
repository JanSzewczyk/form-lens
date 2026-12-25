import { ApiFailure } from "@form-lens/api-client";
import { getTemplateResponseMock } from "@form-lens/api-client/mocks/model";
import { getListTemplatesMockHandler, getListTemplatesResponseMock } from "@form-lens/api-client/mocks/templates";
import type * as React from "react";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { TemplateList } from "~/features/templates/components/template-list";
import { log, resetLog } from "~/tests/unit/mock-logger";
import { apiUrl, HttpResponse, http, problem, server } from "~/tests/unit/msw/server";

vi.mock("~/lib/logger", async () => (await import("~/tests/unit/mock-logger")).loggerModule);

import FormsPage from "./page";

type SearchParams = Record<string, string | Array<string> | undefined>;

/** The queries the page sent to the API: what the URL of the page turned into. */
const apiQueries: Array<URLSearchParams> = [];

async function renderPage(searchParams: SearchParams) {
  return FormsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(searchParams) });
}

/** The API's `search` and `offset` for the URL of the page. */
async function queryOf(searchParams: SearchParams) {
  apiQueries.length = 0;
  await renderPage(searchParams);
  const query = apiQueries[0];
  return { offset: query?.get("offset"), search: query?.get("search") };
}

describe("FormsPage search params", () => {
  beforeEach(() => {
    resetLog();
    apiQueries.length = 0;
    server.use(
      getListTemplatesMockHandler(({ request }) => {
        apiQueries.push(new URL(request.url).searchParams);
        return getListTemplatesResponseMock({ items: [], limit: 12, offset: 0, total: 0 });
      })
    );
  });

  test("loads the first page without a search when the URL has no params", async () => {
    await expect(queryOf({})).resolves.toEqual({ offset: "0", search: null });
  });

  test("passes a trimmed search and the page number", async () => {
    await expect(queryOf({ page: "3", q: "  invoice " })).resolves.toEqual({ offset: "24", search: "invoice" });
  });

  test.each(["0", "abc", "-2", "1.5"])("falls back to page 1 for the page %s", async (page) => {
    await expect(queryOf({ page })).resolves.toEqual({ offset: "0", search: null });
  });

  test("cuts a search to the 100 characters the API accepts", async () => {
    await expect(queryOf({ q: "a".repeat(150) })).resolves.toEqual({ offset: "0", search: "a".repeat(100) });
  });

  test("uses the first value of a repeated parameter", async () => {
    await expect(queryOf({ q: ["invoice", "lease"] })).resolves.toEqual({ offset: "0", search: "invoice" });
  });

  test("keeps the offset of a huge page number inside what the API accepts, so the list is not reported as down", async () => {
    const { offset } = await queryOf({ page: "999999999" });

    expect(Number(offset)).toBeLessThanOrEqual(2 ** 31 - 1);
  });

  test("treats a whitespace-only search as no search", async () => {
    await expect(queryOf({ q: "   " })).resolves.toEqual({ offset: "0", search: null });
  });

  test("still renders when the API refuses the request", async () => {
    server.use(http.get(apiUrl("/v1/templates"), () => problem(500)));

    await expect(renderPage({})).resolves.toBeDefined();
  });
});

/** The props the page gave the template list. */
async function listProps(searchParams: SearchParams = {}) {
  const page = (await renderPage(searchParams)) as React.ReactElement<{ children: Array<React.ReactNode> }>;
  const list = page.props.children.find(
    (child): child is React.ReactElement<React.ComponentProps<typeof TemplateList>> =>
      (child as React.ReactElement)?.type === TemplateList
  );
  return list?.props;
}

describe("FormsPage list state", () => {
  beforeEach(() => {
    resetLog();
  });

  test("gives the list the items, the total and the page size of a 200", async () => {
    const templates = Array.from({ length: 2 }, () => getTemplateResponseMock());
    server.use(
      getListTemplatesMockHandler(getListTemplatesResponseMock({ items: templates, limit: 12, offset: 0, total: 41 }))
    );

    await expect(listProps()).resolves.toMatchObject({ result: { pageSize: 12, status: "ok", templates, total: 41 } });
  });

  test("gives the list an unavailable state without the API's own text, and logs it with its status code", async () => {
    server.use(http.get(apiUrl("/v1/templates"), () => problem(422, { title: "Unprocessable content: secret-table" })));

    const props = await listProps();

    expect(props?.result).toEqual({ status: "unavailable" });
    expect(log.withMetadata).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 422 }));
    expect(log.warn).toHaveBeenCalledOnce();
  });

  test("logs an unreachable API once, with the error", async () => {
    server.use(http.get(apiUrl("/v1/templates"), () => HttpResponse.error()));

    const props = await listProps();

    expect(props?.result).toEqual({ status: "unavailable" });
    expect(log.withError).toHaveBeenCalledWith(
      expect.objectContaining({ cause: expect.any(TypeError), failure: ApiFailure.NETWORK })
    );
  });
});
