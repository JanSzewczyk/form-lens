import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError } from "./api-error";

type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>;
type Body = unknown;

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

  it.each(["not a url", "api.internal:8000"])(
    "returns a refused ApiError without sending when FORMLENS_API_URL is %j",
    async (apiUrl) => {
      const { customFetch } = await loadFetcher(apiUrl);
      const mock = stubFetch(jsonResponse({}));

      const [error, data] = await customFetch("/health", { method: "GET" });

      expect(data).toBeNull();
      expect(error).toMatchObject({ failure: "refused", isRetryable: false });
      expect(mock).not.toHaveBeenCalled();
    },
  );

  it("resolves the path against the configured base URL", async () => {
    const { customFetch } = await loadFetcher();
    const mock = stubFetch(jsonResponse({ status: "ok" }));

    await customFetch("/v1/templates?limit=5", { method: "GET" });

    expect(sentRequest(mock).url).toBe("http://localhost:8000/v1/templates?limit=5");
  });

  it.each([
    "//evil.example/v1/templates",
    "https://evil.example/v1/templates",
    "/v1\\templates",
    "/v1/templates/..",
    "/v1/templates/../extractions",
    "/v1/templates/%2e%2e",
  ])("refuses a path that leaves the configured origin or endpoint without sending it: %s", async (path) => {
    const { customFetch } = await loadFetcher();
    const mock = stubFetch(jsonResponse({}));

    const [error, data] = await customFetch(path, { method: "GET" });

    expect(data).toBeNull();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code: "validation", failure: "refused", isRetryable: false });
    expect(mock).not.toHaveBeenCalled();
  });

  it("returns [null, data] for a 2xx answer", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(jsonResponse({ id: "t1" }, { status: 201 }));

    expect(await customFetch<Body>("/v1/templates", { method: "POST" })).toEqual([null, { id: "t1" }]);
  });

  it("returns an error status as an ApiError instead of throwing", async () => {
    const { customFetch } = await loadFetcher();
    const problem = { type: "about:blank", title: "Not Found", status: 404 };
    stubFetch(jsonResponse(problem, { status: 404, headers: { "content-type": "application/problem+json" } }));

    const [error, data] = await customFetch("/v1/templates/x?search=private", { method: "GET" });

    expect(data).toBeNull();
    expect(error).toMatchObject({ code: "not-found", failure: "http", problem, status: 404 });
    expect(error?.message).not.toContain("private");
  });

  it("returns a non-JSON body as text", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response("pong", { status: 200, headers: { "content-type": "text/plain" } }));

    expect(await customFetch<Body>("/ping", { method: "GET" })).toEqual([null, "pong"]);
  });

  it("treats a body without a content type as text", async () => {
    const { customFetch } = await loadFetcher();
    // A string body gets `text/plain` from the Response constructor; bytes get no content type at all.
    stubFetch(new Response(new TextEncoder().encode("raw"), { status: 200 }));

    expect(await customFetch<Body>("/raw", { method: "GET" })).toEqual([null, "raw"]);
  });

  it("keeps a broken body labelled JSON as text, so an error status stays an HTTP error", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response("<html>bad gateway</html>", { status: 502, headers: { "content-type": "application/json" } }));

    const [error] = await customFetch("/v1/templates", { method: "GET" });

    expect(error).toMatchObject({ code: "unavailable", failure: "http", problem: undefined, status: 502 });
  });

  it.each([204, 205])("returns no body for status %i", async (status) => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response(null, { status }));

    expect(await customFetch<Body>("/v1/templates/t1", { method: "DELETE" })).toEqual([null, undefined]);
  });

  it("reads no body of a 304 answer", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response(null, { status: 304 }));

    const [error] = await customFetch("/v1/templates/t1", { method: "GET" });

    expect(error).toMatchObject({ failure: "http", status: 304 });
  });

  it("returns no body for an empty response", async () => {
    const { customFetch } = await loadFetcher();
    stubFetch(new Response("", { status: 200, headers: { "content-type": "application/json" } }));

    expect(await customFetch<Body>("/empty", { method: "GET" })).toEqual([null, undefined]);
  });

  it("sends the method, body and headers of the call", async () => {
    const { customFetch } = await loadFetcher();
    const mock = stubFetch(jsonResponse({}));

    await customFetch("/v1/templates", {
      body: JSON.stringify({ name: "Invoice" }),
      headers: { accept: "application/json" },
      method: "POST",
    });

    const { init } = sentRequest(mock);
    expect(init).toMatchObject({ body: '{"name":"Invoice"}', method: "POST" });
    expect(new Headers(init.headers).get("accept")).toBe("application/json");
  });

  describe("defaults", () => {
    it("sends no-store, does not follow redirects and sets a deadline", async () => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({}));

      await customFetch("/health", { method: "GET" });

      const { init } = sentRequest(mock);
      expect(init).toMatchObject({ cache: "no-store", redirect: "manual" });
      expect(init.signal).toBeInstanceOf(AbortSignal);
      expect(init).not.toHaveProperty("timeoutMs");
    });

    it("keeps a cache mode the call sets", async () => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({}));

      await customFetch("/health", { cache: "force-cache", method: "GET" });

      expect(sentRequest(mock).init.cache).toBe("force-cache");
    });

    it("sets no cache mode next to next.revalidate, which Next.js would ignore together", async () => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({}));

      await customFetch("/health", { method: "GET", next: { revalidate: 60 } } as RequestInit);

      expect(sentRequest(mock).init).not.toHaveProperty("cache");
    });

    it.each([{ tags: ["health"] }, null])("sends no-store when next holds no revalidate: %j", async (next) => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({}));

      await customFetch("/health", { method: "GET", next } as RequestInit);

      expect(sentRequest(mock).init.cache).toBe("no-store");
    });

    it("maps a call that outlives timeoutMs to a timeout", async () => {
      const { customFetch } = await loadFetcher();
      vi.stubGlobal(
        "fetch",
        vi.fn<typeof fetch>().mockImplementation(
          (_url, init) =>
            new Promise((_resolve, reject) => {
              init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
            }),
        ),
      );

      const [error] = await customFetch("/health", { method: "GET", timeoutMs: 20 });

      expect(error).toMatchObject({ code: "timeout", failure: "timeout", isRetryable: true });
    });

    it("combines a caller's signal with the deadline: a cancel is an abort", async () => {
      const { customFetch } = await loadFetcher();
      const controller = new AbortController();
      controller.abort();
      const mock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
        init?.signal?.throwIfAborted();
        return jsonResponse({});
      });
      vi.stubGlobal("fetch", mock);

      const [error] = await customFetch("/health", { method: "GET", signal: controller.signal });

      expect(error).toMatchObject({ code: "cancelled", failure: "aborted", isRetryable: false });
      expect(sentRequest(mock).init.signal).not.toBe(controller.signal);
    });

    it("maps a lost connection to network", async () => {
      const { customFetch } = await loadFetcher();
      vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed")));

      const [error] = await customFetch("/health", { method: "GET" });

      expect(error).toMatchObject({ code: "unavailable", failure: "network", isRetryable: true });
    });

    it("throws again what is not a fetch failure, since that is a bug", async () => {
      const { customFetch } = await loadFetcher();
      vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockRejectedValue(new RangeError("bug")));

      await expect(customFetch("/health", { method: "GET" })).rejects.toThrow("bug");
    });
  });

  describe("with the schema of the success body", () => {
    const schema = z.object({ id: z.string(), required: z.boolean().default(false) });

    it("returns the parsed body, with defaults applied, and does not send the schema to fetch", async () => {
      const { customFetch } = await loadFetcher();
      const mock = stubFetch(jsonResponse({ id: "t1" }));

      expect(await customFetch<Body>("/v1/templates/t1", { method: "GET", schema })).toEqual([
        null,
        { id: "t1", required: false },
      ]);
      expect(sentRequest(mock).init).not.toHaveProperty("schema");
    });

    it("returns a contract error for a success body that breaks the contract", async () => {
      const { customFetch } = await loadFetcher();
      stubFetch(jsonResponse({ id: 7 }, { headers: { "content-type": "application/json", "x-request-id": "req-1" } }));

      const [error, data] = await customFetch("/v1/templates/t1?search=private", { method: "GET", schema });

      expect(data).toBeNull();
      expect(error).toMatchObject({
        code: "data-corruption",
        failure: "contract",
        isRetryable: false,
        requestId: "req-1",
        status: 200,
      });
      expect(error?.message).toContain("/v1/templates/t1");
      expect(error?.message).not.toContain("private");
      expect(error?.cause).toBeInstanceOf(z.ZodError);
    });

    it("leaves requestId undefined when the contract break has no X-Request-ID", async () => {
      const { customFetch } = await loadFetcher();
      stubFetch(jsonResponse({ id: 7 }));

      const [error] = await customFetch("/v1/templates/t1", { method: "GET", schema });

      expect(error?.requestId).toBeUndefined();
    });

    it("does not check an error body", async () => {
      const { customFetch } = await loadFetcher();
      const problem = { status: 404, title: "Not Found" };
      stubFetch(jsonResponse(problem, { status: 404, headers: { "content-type": "application/problem+json" } }));

      const [error] = await customFetch("/v1/templates/t1", { method: "GET", schema });

      expect(error).toMatchObject({ failure: "http", problem, status: 404 });
    });
  });
});
