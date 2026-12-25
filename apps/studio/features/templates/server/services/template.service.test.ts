import { ApiError, ApiFailure } from "@form-lens/api-client";
import { getFieldSpecMock, getTemplateResponseMock } from "@form-lens/api-client/mocks/model";
import {
  getGetTemplateMockHandler,
  getListTemplatesMockHandler,
  getListTemplatesResponseMock
} from "@form-lens/api-client/mocks/templates";
import type { TemplateResponse } from "@form-lens/api-client/schemas/template-response";
import { describe, expect, test, vi } from "vitest";

import { apiUrl, HttpResponse, http, onlyFor, problem, server } from "~/tests/unit/msw/server";

import { getFormOption, getTemplate, listFormOptions, listTemplates } from "./template.service";

const ID = "6f1c1b5e-0f0e-4b1e-9d36-3f0d8f9c2a10";

/** Answers every request with a 500 and records its URL, so a test can show that nothing was sent. */
function recordApiRequests(): Array<string> {
  const sent: Array<string> = [];
  server.use(
    http.all("*", ({ request }) => {
      sent.push(request.url);
      return problem(500);
    })
  );
  return sent;
}

describe("getTemplate", () => {
  test("returns the template of a 200", async () => {
    const template = getTemplateResponseMock({ id: ID });
    server.use(getGetTemplateMockHandler(onlyFor(ID, template)));

    await expect(getTemplate(ID)).resolves.toEqual([null, template]);
  });

  test("returns a 404 as a not-found error (AC21)", async () => {
    server.use(http.get(apiUrl("/v1/templates/:id"), () => problem(404, { title: "Template not found" })));

    const [error, template] = await getTemplate("11111111-1111-4111-8111-111111111111");

    expect(template).toBeNull();
    expect(error).toMatchObject({ failure: ApiFailure.HTTP, isNotFound: true, status: 404 });
  });

  test("returns a 422 for an id the API cannot read as a validation error (AC21)", async () => {
    server.use(http.get(apiUrl("/v1/templates/:id"), () => problem(422, { title: "Request validation failed" })));

    const [error] = await getTemplate("44444444-4444-4444-8444-444444444444");

    expect(error).toMatchObject({ isValidation: true, status: 422 });
  });

  test.each([
    ["not-a-uuid"],
    ["../extractions"],
    ["..%2Fextractions"],
    [`${ID}/../../extractions`],
    [""],
    [` ${ID} `],
    [`${ID}\n`],
    [`${ID}?x=1`],
    ["../EXTRACTIONS"]
  ])("answers the id %j as not found without sending it to the API", async (id) => {
    const sent = recordApiRequests();

    const [error, template] = await getTemplate(id);

    expect(template).toBeNull();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ failure: ApiFailure.REFUSED, isNotFound: true });
    expect(sent).toEqual([]);
  });

  test.each([
    ["an upper-case UUID", ID.toUpperCase()],
    ["a UUIDv7 as the API creates it", "019a6f3e-8c2b-7d41-9a3e-5b2c1d0e4f6a"],
    ["an upper-case UUIDv7", "019A6F3E-8C2B-7D41-9A3E-5B2C1D0E4F6A"]
  ])("sends %s to the API as it is", async (_case, id) => {
    const paths: Array<string> = [];
    server.use(
      http.get(apiUrl("/v1/templates/:id"), ({ request }) => {
        paths.push(new URL(request.url).pathname);
        return problem(404, { title: "Template not found" });
      })
    );

    const [error] = await getTemplate(id);

    expect(error?.isNotFound).toBe(true);
    expect(paths).toEqual([`/v1/templates/${id}`]);
  });

  test("returns the template of a 200 for an upper-case UUID", async () => {
    const id = ID.toUpperCase();
    const template = getTemplateResponseMock({ id, name: "VAT invoice" });
    server.use(getGetTemplateMockHandler(onlyFor(id, template)));

    await expect(getTemplate(id)).resolves.toEqual([null, template]);
  });

  test.each([
    ["a body of another shape", () => HttpResponse.json({ id: ID, name: 7 })],
    ["a null body", () => HttpResponse.json(null)],
    ["a list", () => HttpResponse.json([getTemplateResponseMock({ id: ID })])],
    [
      "a template without fields",
      () => {
        const { fields: _fields, ...rest } = getTemplateResponseMock({ id: ID });
        return HttpResponse.json(rest);
      }
    ],
    [
      "a field of an unknown type",
      () =>
        HttpResponse.json(
          getTemplateResponseMock({ fields: [{ ...getFieldSpecMock(), type: "signature" as never }], id: ID })
        )
    ],
    ["a string version", () => HttpResponse.json({ ...getTemplateResponseMock({ id: ID }), version: "3" })],
    ["an HTML page", () => HttpResponse.html("<html><body>Gateway</body></html>")],
    ["an empty body", () => new HttpResponse(null, { status: 200 })]
  ])("returns a 200 with %s as a contract error instead of a template", async (_case, answer) => {
    server.use(http.get(apiUrl(`/v1/templates/${ID}`), answer));

    const [error, template] = await getTemplate(ID);

    expect(template).toBeNull();
    expect(error?.failure).toBe(ApiFailure.CONTRACT);
  });

  test.each([[500], [502], [503], [400], [401], [403]])(
    "returns a %i as an HTTP error, not as not found",
    async (status) => {
      server.use(http.get(apiUrl(`/v1/templates/${ID}`), () => problem(status)));

      const [error] = await getTemplate(ID);

      expect(error).toMatchObject({ failure: ApiFailure.HTTP, isNotFound: false, status });
    }
  );

  test("returns an unreachable API as a network error instead of throwing", async () => {
    server.use(http.get(apiUrl("/v1/templates/:id"), () => HttpResponse.error()));

    const [error] = await getTemplate("33333333-3333-4333-8333-333333333333");

    expect(error?.failure).toBe(ApiFailure.NETWORK);
  });
});

describe("listFormOptions", () => {
  test("returns only the id and the name of each form, in the API's order", async () => {
    const templates = [getTemplateResponseMock({ name: "VAT invoice" }), getTemplateResponseMock({ name: "Receipt" })];
    server.use(getListTemplatesMockHandler(getListTemplatesResponseMock({ items: templates })));

    const [error, options] = await listFormOptions();

    expect(error).toBeNull();
    expect(options).toEqual(templates.map(({ id, name }) => ({ id, name })));
  });

  test("asks for 100 forms, the most one request returns, with a 3 s timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const queries: Array<URLSearchParams> = [];
    server.use(
      getListTemplatesMockHandler(({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return getListTemplatesResponseMock({ items: [] });
      })
    );

    await listFormOptions();

    expect(Object.fromEntries(queries[0] ?? [])).toEqual({ limit: "100" });
    expect(timeout).toHaveBeenCalledWith(3000);
  });

  test("returns a failed call as its error", async () => {
    server.use(http.get(apiUrl("/v1/templates"), () => problem(503)));

    const [error, options] = await listFormOptions();

    expect(options).toBeNull();
    expect(error).toMatchObject({ failure: ApiFailure.HTTP, status: 503 });
  });
});

describe("getFormOption", () => {
  test("returns only the id and the name of the form, with a 3 s timeout", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    server.use(getGetTemplateMockHandler(onlyFor(ID, getTemplateResponseMock({ id: ID, name: "Receipt" }))));

    await expect(getFormOption(ID)).resolves.toEqual([null, { id: ID, name: "Receipt" }]);
    expect(timeout).toHaveBeenCalledWith(3000);
  });

  test.each([
    [404, true],
    [503, false]
  ])("returns a %i as an HTTP error, not found: %s", async (status, isNotFound) => {
    server.use(http.get(apiUrl(`/v1/templates/${ID}`), () => problem(status)));

    const [error, option] = await getFormOption(ID);

    expect(option).toBeNull();
    expect(error).toMatchObject({ failure: ApiFailure.HTTP, isNotFound, status });
  });

  test("answers an id that is not a UUID as not found without sending it to the API", async () => {
    const sent = recordApiRequests();

    const [error] = await getFormOption("../extractions");

    expect(error).toMatchObject({ failure: ApiFailure.REFUSED, isNotFound: true });
    expect(sent).toEqual([]);
  });
});

describe("listTemplates", () => {
  const firstPage = { page: 1, search: "" };

  /** Answers `GET /v1/templates` with a page and records the query the service sent. */
  function answerWithPage(page: { items?: Array<TemplateResponse>; total: number }) {
    const queries: Array<URLSearchParams> = [];
    server.use(
      getListTemplatesMockHandler(({ request }) => {
        queries.push(new URL(request.url).searchParams);
        return getListTemplatesResponseMock({ items: [], limit: 12, offset: 0, ...page });
      })
    );
    return queries;
  }

  test("returns the page of a 200", async () => {
    const templates = Array.from({ length: 2 }, () => getTemplateResponseMock());
    answerWithPage({ items: templates, total: 41 });

    const [error, page] = await listTemplates(firstPage);

    expect(error).toBeNull();
    expect(page).toMatchObject({ items: templates, total: 41 });
  });

  test("forwards the search and asks for 12 forms from the start", async () => {
    const queries = answerWithPage({ total: 0 });

    await listTemplates({ page: 1, search: "invoice" });

    expect(queries[0]?.get("search")).toBe("invoice");
    expect(queries[0]?.get("limit")).toBe("12");
    expect(queries[0]?.get("offset")).toBe("0");
  });

  test("leaves the search out when it is empty", async () => {
    const queries = answerWithPage({ total: 0 });

    await listTemplates(firstPage);

    expect(queries[0]?.has("search")).toBe(false);
  });

  test("sends no search for a whitespace-only one (the service does not rely on its caller to trim)", async () => {
    const queries = answerWithPage({ total: 0 });

    await listTemplates({ page: 1, search: "   " });

    expect(queries[0]?.has("search")).toBe(false);
  });

  test("maps page 3 to an offset of two pages", async () => {
    const queries = answerWithPage({ total: 30 });

    await listTemplates({ page: 3, search: "" });

    expect(queries[0]?.get("offset")).toBe("24");
  });

  test("returns a refusal as an HTTP error, even with an empty body", async () => {
    server.use(http.get(apiUrl("/v1/templates"), () => new HttpResponse(null, { status: 500 })));

    const [error] = await listTemplates(firstPage);

    expect(error).toMatchObject({ failure: ApiFailure.HTTP, status: 500 });
  });

  test("gives the request a 3 s timeout signal", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    answerWithPage({ total: 0 });

    await listTemplates(firstPage);

    expect(timeout).toHaveBeenCalledWith(3000);
  });

  test("returns a stalled API as a timeout once the timeout signal aborts", async () => {
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort(new DOMException("timed out", "TimeoutError")));
    answerWithPage({ total: 0 });

    const [error] = await listTemplates(firstPage);

    expect(error?.failure).toBe(ApiFailure.TIMEOUT);
  });
});
