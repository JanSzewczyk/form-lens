import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { createLogger } from "~/lib/logger";
import { proxy } from "~/proxy";

vi.mock("~/lib/logger", () => {
  const mockLogger = {
    debug: vi.fn(),
    info: vi.fn(),
    withMetadata: vi.fn()
  };
  mockLogger.withMetadata.mockReturnValue(mockLogger);

  return {
    createLogger: vi.fn(() => mockLogger)
  };
});

describe("proxy", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("creates a request-scoped logger with method, url and userAgent", () => {
    const request = new NextRequest("https://example.com/api/health", {
      headers: { "user-agent": "vitest" },
      method: "GET"
    });

    proxy(request);

    expect(createLogger).toHaveBeenCalledWith({
      method: "GET",
      requestId: expect.any(String),
      url: request.url,
      userAgent: "vitest"
    });
  });

  test("logs the incoming request and the completed request", () => {
    const request = new NextRequest("https://example.com/", { method: "GET" });

    proxy(request);

    const requestLogger = vi.mocked(createLogger).mock.results[0]?.value;
    expect(requestLogger.info).toHaveBeenCalledWith("Incoming request");
    expect(requestLogger.withMetadata).toHaveBeenCalledWith({
      duration: expect.any(Number),
      status: expect.any(Number)
    });
    expect(requestLogger.info).toHaveBeenCalledWith("Request completed");
  });

  test("sets the X-Request-ID response header to the same id used for logging", () => {
    const request = new NextRequest("https://example.com/", { method: "GET" });

    const response = proxy(request);
    const requestId = response.headers.get("X-Request-ID");

    expect(requestId).toBeTruthy();
    expect(createLogger).toHaveBeenCalledWith(expect.objectContaining({ requestId }));
  });

  test("logs the polled /api/formlens-status request at debug, not at info", () => {
    const request = new NextRequest("https://example.com/api/formlens-status", { method: "GET" });

    proxy(request);

    const requestLogger = vi.mocked(createLogger).mock.results[0]?.value;
    expect(requestLogger.info).not.toHaveBeenCalled();
    expect(requestLogger.debug).toHaveBeenCalledWith("Incoming request");
    expect(requestLogger.debug).toHaveBeenCalledWith("Request completed");
  });
});

describe("proxy log level by path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test("keeps other API paths at info and never at debug", () => {
    proxy(new NextRequest("https://example.com/api/health", { method: "GET" }));

    const requestLogger = vi.mocked(createLogger).mock.results[0]?.value;
    expect(requestLogger.info).toHaveBeenCalledWith("Incoming request");
    expect(requestLogger.info).toHaveBeenCalledWith("Request completed");
    expect(requestLogger.debug).not.toHaveBeenCalled();
  });

  test("keeps a page path at info and never at debug", () => {
    proxy(new NextRequest("https://example.com/forms", { method: "GET" }));

    const requestLogger = vi.mocked(createLogger).mock.results[0]?.value;
    expect(requestLogger.info).toHaveBeenCalledWith("Incoming request");
    expect(requestLogger.debug).not.toHaveBeenCalled();
  });

  test("logs the polled path at debug when it has a query string", () => {
    proxy(new NextRequest("https://example.com/api/formlens-status?t=1", { method: "GET" }));

    const requestLogger = vi.mocked(createLogger).mock.results[0]?.value;
    expect(requestLogger.info).not.toHaveBeenCalled();
    expect(requestLogger.debug).toHaveBeenCalledWith("Incoming request");
  });

  test("does not quiet a different path that only starts with the polled one", () => {
    proxy(new NextRequest("https://example.com/api/formlens-status-history", { method: "GET" }));

    const requestLogger = vi.mocked(createLogger).mock.results[0]?.value;
    expect(requestLogger.info).toHaveBeenCalledWith("Incoming request");
    expect(requestLogger.debug).not.toHaveBeenCalled();
  });

  test("still sets X-Request-ID on the polled path", () => {
    const response = proxy(new NextRequest("https://example.com/api/formlens-status", { method: "GET" }));

    expect(response.headers.get("X-Request-ID")).toBeTruthy();
  });
});
