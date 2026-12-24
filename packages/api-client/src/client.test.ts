import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getListExtractionsResponseMock } from "./generated/extractions/extractions.faker";
import { listExtractions } from "./generated/extractions/extractions";
import { getHealth } from "./generated/health/health";
import { getListTemplatesResponseMock } from "./generated/templates/templates.faker";
import { getTemplate, listTemplates } from "./generated/templates/templates";
import { ApiError } from "./index";

function stubFetch(body: unknown, status = 200) {
  const mock = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }),
  );
  vi.stubGlobal("fetch", mock);
  return mock;
}

function requestedUrl(mock: ReturnType<typeof stubFetch>): string {
  return String(mock.mock.calls[0]?.[0]);
}

describe("generated client", () => {
  beforeEach(() => {
    vi.stubEnv("FORMLENS_API_URL", "http://localhost:8000");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("sends a generated call to FORMLENS_API_URL", async () => {
    const mock = stubFetch({ status: "ok" });

    const result = await getHealth();

    expect(requestedUrl(mock)).toBe("http://localhost:8000/health");
    expect(result).toEqual([null, { status: "ok" }]);
  });

  it("puts query parameters into the URL", async () => {
    const mock = stubFetch(getListTemplatesResponseMock());

    await listTemplates({ limit: 5 });

    expect(new URL(requestedUrl(mock)).searchParams.get("limit")).toBe("5");
  });

  it("puts the template search term into the URL", async () => {
    const mock = stubFetch(getListTemplatesResponseMock());

    await listTemplates({ search: "inv" });

    expect(requestedUrl(mock)).toContain("search=inv");
    expect(new URL(requestedUrl(mock)).searchParams.get("search")).toBe("inv");
  });

  it("sends a repeated status filter as separate parameters, not a comma list", async () => {
    const mock = stubFetch(getListExtractionsResponseMock());

    await listExtractions({ status: ["pending", "running"], template_id: "tpl-1", limit: 10 });

    const url = requestedUrl(mock);
    expect(url).toContain("status=pending&status=running");
    expect(url).not.toContain(",");
    const params = new URL(url).searchParams;
    expect(params.getAll("status")).toEqual(["pending", "running"]);
    expect(params.get("template_id")).toBe("tpl-1");
    expect(params.get("limit")).toBe("10");
  });

  it("sends the sort column and direction", async () => {
    const mock = stubFetch(getListExtractionsResponseMock());

    await listExtractions({ sort: "finished_at", order: "asc" });

    const params = new URL(requestedUrl(mock)).searchParams;
    expect(params.get("sort")).toBe("finished_at");
    expect(params.get("order")).toBe("asc");
  });

  it("encodes a path parameter into one segment", async () => {
    const mock = stubFetch({ type: "about:blank", title: "Not Found", status: 404 }, 404);

    await getTemplate("a?x=1");

    expect(new URL(requestedUrl(mock)).pathname).toBe("/v1/templates/a%3Fx%3D1");
  });

  it("returns a documented error status as an ApiError", async () => {
    const problem = { type: "about:blank", title: "Not Found", status: 404 };
    stubFetch(problem, 404);

    const [error, data] = await getTemplate("missing");

    expect(data).toBeNull();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ isNotFound: true, problem, status: 404 });
  });

  it("returns a contract error for a success body that does not match the contract", async () => {
    stubFetch({ items: [] });

    const [error] = await getTemplate("t1");

    expect(error).toMatchObject({ failure: "contract" });
  });
});
