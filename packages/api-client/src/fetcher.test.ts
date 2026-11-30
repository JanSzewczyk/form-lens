import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;

async function loadFetcher(apiUrl: string | undefined = "http://localhost:8000") {
  vi.stubEnv("FORMLENS_API_URL", apiUrl);
  return import("./fetcher");
}

function stubFetch(response: Response): FetchMock {
  const mock = vi.fn<typeof fetch>().mockResolvedValue(response);
  vi.stubGlobal("fetch", mock);
  return mock;
}

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
}

function sentRequest(mock: FetchMock): { url: string; init: RequestInit } {
  const [url, init] = mock.mock.calls[0] ?? [];
  return { url: String(url), init: init ?? {} };
}

describe("customFetch", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([undefined, ""])("falls back to %j as http://localhost:8000 when FORMLENS_API_URL is unset or empty", async (apiUrl) => {
    const { customFetch } = await loadFetcher(apiUrl);
    const mock = stubFetch(jsonResponse({}));

    await customFetch("/health", { method: "GET" });

    expect(sentRequest(mock).url).toBe("http://localhost:8000/health");
  });

  it("reads FORMLENS_API_URL on every call and keeps only its origin", async () => {
    const { customFetch } = await loadFetcher("https://api.example.com/base");
    const mock = vi.fn<typeof fetch>().mockImplementation(async () => jsonResponse({}));
    vi.stubGlobal("fetch", mock);

    await customFetch("/health", { method: "GET" });
    vi.stubEnv("FORMLENS_API_URL", "http://api.internal:8000");
    await customFetch("/health", { method: "GET" });

    expect(mock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.example.com/health",
      "http://api.internal:8000/health",
    ]);
  });

  it("resolves the path against the configured base URL", async () => {
    const { customFetch } = await loadFetcher();
    const mock = stubFetch(jsonResponse({ status: "ok" }));

    await customFetch("/v1/templates?limit=5", { method: "GET" });

    expect(sentRequest(mock).url).toBe("http://localhost:8000/v1/templates?limit=5");
  });

  it.each(["//evil.example/v1/templates", "https://evil.example/v1/templates"])(
    "refuses a path that leaves the configured origin: %s",
    async (path) => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({}));

      await expect(customFetch(path, { method: "GET" })).rejects.toThrow("outside the configured");
      expect(mock).not.toHaveBeenCalled();
    },
  );

  it("returns data, status and headers for a JSON response", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(jsonResponse({ id: "t1" }, { status: 201, headers: { "content-type": "application/json", etag: "v1" } }));

    const result = await customFetch<{ data: unknown; status: number; headers: Headers }>("/v1/templates", {
      method: "POST",
    });

    expect(result.status).toBe(201);
    expect(result.data).toEqual({ id: "t1" });
    expect(result.headers.get("etag")).toBe("v1");
  });

  it("returns an error status as a value instead of throwing", async () => {
    const { customFetch } = await loadFetcher();
    const problem = { type: "about:blank", title: "Not Found", status: 404 };
    stubFetch(jsonResponse(problem, { status: 404, headers: { "content-type": "application/problem+json" } }));

    const result = await customFetch<{ data: unknown; status: number }>("/v1/templates/x", { method: "GET" });

    expect(result).toMatchObject({ status: 404, data: problem });
  });

  it("returns a non-JSON body as text", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response("pong", { status: 200, headers: { "content-type": "text/plain" } }));

    const result = await customFetch<{ data: unknown }>("/ping", { method: "GET" });

    expect(result.data).toBe("pong");
  });

  it("treats a body without a content type as text", async () => {
    const { customFetch } = await loadFetcher();
    // A string body gets `text/plain` from the Response constructor; bytes get no content type at all.
    stubFetch(new Response(new TextEncoder().encode("raw"), { status: 200 }));

    const result = await customFetch<{ data: unknown }>("/raw", { method: "GET" });

    expect(result.data).toBe("raw");
  });

  it.each([204, 205, 304])("returns no body for status %i", async (status) => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response(null, { status }));

    const result = await customFetch<{ data: unknown; status: number }>("/v1/templates/t1", { method: "DELETE" });

    expect(result).toMatchObject({ status, data: undefined });
  });

  it("returns no body for an empty response", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response("", { status: 200, headers: { "content-type": "application/json" } }));

    const result = await customFetch<{ data: unknown }>("/empty", { method: "GET" });

    expect(result.data).toBeUndefined();
  });

  it("sends the headers of the call", async () => {
    const { customFetch } = await loadFetcher();
    const mock = stubFetch(jsonResponse({}));

    await customFetch("/v1/templates", { method: "GET", headers: { accept: "application/json" } });

    expect(new Headers(sentRequest(mock).init.headers).get("accept")).toBe("application/json");
  });

  it("passes the method and body of the call to fetch", async () => {
    const { customFetch } = await loadFetcher();
    const mock = stubFetch(jsonResponse({}));

    await customFetch("/v1/templates", { method: "POST", body: JSON.stringify({ name: "Invoice" }) });

    expect(sentRequest(mock).init).toMatchObject({ method: "POST", body: '{"name":"Invoice"}' });
  });


  describe("with the schema of the success body", () => {
    const schema = z.object({ id: z.string(), required: z.boolean().default(false) });

    it("returns the parsed body, with defaults applied, and does not send the schema to fetch", async () => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({ id: "t1" }));

      const result = await customFetch<{ data: unknown }>("/v1/templates/t1", { method: "GET", schema });

      expect(result.data).toEqual({ id: "t1", required: false });
      expect(sentRequest(mock).init).not.toHaveProperty("schema");
    });

    it("throws ApiResponseValidationError for a success body that breaks the contract", async () => {
      const { ApiResponseValidationError, customFetch } = await loadFetcher();
      stubFetch(jsonResponse({ id: 7 }));

      const call = customFetch("/v1/templates/t1?search=private", { method: "GET", schema });

      await expect(call).rejects.toBeInstanceOf(ApiResponseValidationError);
      await expect(call).rejects.toMatchObject({
        issues: [expect.objectContaining({ path: ["id"] })],
        message: expect.not.stringContaining("private"),
        path: "/v1/templates/t1",
        status: 200,
      });
    });

    it("does not check an error body", async () => {
      const { customFetch } = await loadFetcher();
      const problem = { status: 404, title: "Not Found" };
      stubFetch(jsonResponse(problem, { status: 404, headers: { "content-type": "application/problem+json" } }));

      const result = await customFetch<{ data: unknown }>("/v1/templates/t1", { method: "GET", schema });

      expect(result.data).toEqual(problem);
    });
  });
});
