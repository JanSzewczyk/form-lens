import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, ApiErrorCode, ApiFailure, apiErrorFromResponse, apiErrorFromThrown } from "./api-error";

const PROBLEM = {
  detail: "secret-file.pdf is empty",
  request_id: "req-body",
  status: 404,
  title: "Not Found",
  type: "https://formlens.dev/problems/not-found",
};

describe("apiErrorFromResponse", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    [400, ApiErrorCode.VALIDATION, false],
    [401, ApiErrorCode.PERMISSION_DENIED, false],
    [403, ApiErrorCode.PERMISSION_DENIED, false],
    [404, ApiErrorCode.NOT_FOUND, false],
    [409, ApiErrorCode.CONFLICT, false],
    [413, ApiErrorCode.VALIDATION, false],
    [415, ApiErrorCode.VALIDATION, false],
    [422, ApiErrorCode.VALIDATION, false],
    [429, ApiErrorCode.RATE_LIMITED, true],
    [500, ApiErrorCode.EXTERNAL_API, true],
    [502, ApiErrorCode.UNAVAILABLE, true],
    [503, ApiErrorCode.UNAVAILABLE, true],
    [504, ApiErrorCode.TIMEOUT, true],
    [418, ApiErrorCode.EXTERNAL_API, false],
  ])("maps %i to %s (retryable %s)", (status, code, isRetryable) => {
    const error = apiErrorFromResponse("/v1/templates/t1", status, new Headers(), undefined);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ code, failure: ApiFailure.HTTP, isRetryable, name: "ApiError", status });
    expect(error.message).toBe(`The FormLens API answered /v1/templates/t1 with ${status}.`);
  });

  it("sets the flags from the code", () => {
    const of = (status: number) => apiErrorFromResponse("/x", status, new Headers(), undefined);

    expect(of(404)).toMatchObject({ isConflict: false, isNotFound: true, isValidation: false });
    expect(of(409)).toMatchObject({ isConflict: true, isNotFound: false, isValidation: false });
    expect(of(422)).toMatchObject({ isConflict: false, isNotFound: false, isValidation: true });
  });

  it("parses Problem Details but keeps them out of the error's own properties", () => {
    const error = apiErrorFromResponse("/x", 404, new Headers(), PROBLEM);

    expect(error.problem).toEqual(PROBLEM);
    expect(error.problemType).toBe(PROBLEM.type);
    expect(JSON.stringify({ ...error })).not.toContain("secret-file");
    expect(error.message).not.toContain("secret-file");
  });

  it("gives a log context with the error's facts and without the problem's detail", () => {
    const error = apiErrorFromResponse("/x", 503, new Headers({ "x-request-id": "req-1" }), { ...PROBLEM, status: 503 });

    expect(error.logContext).toEqual({
      errorCode: ApiErrorCode.UNAVAILABLE,
      failure: ApiFailure.HTTP,
      isRetryable: true,
      problemType: PROBLEM.type,
      requestId: "req-1",
      statusCode: 503,
    });
    expect(JSON.stringify(error.logContext)).not.toContain("secret-file");
    expect(Object.keys({ ...error })).not.toContain("logContext");
  });

  it("leaves problem undefined for a body that is not Problem Details", () => {
    const error = apiErrorFromResponse("/x", 502, new Headers(), "<html>bad gateway</html>");

    expect(error.problem).toBeUndefined();
    expect(error.problemType).toBeUndefined();
  });

  it("takes requestId from the X-Request-ID header first, then from the body, else undefined", () => {
    expect(apiErrorFromResponse("/x", 404, new Headers({ "x-request-id": "req-header" }), PROBLEM).requestId).toBe(
      "req-header",
    );
    expect(apiErrorFromResponse("/x", 404, new Headers(), PROBLEM).requestId).toBe("req-body");
    expect(apiErrorFromResponse("/x", 404, new Headers(), { ...PROBLEM, request_id: null }).requestId).toBeUndefined();
  });

  it.each([
    ["7", 7000],
    [" 30 ", 30_000],
    ["0", undefined],
    ["soon", undefined],
    ["30abc", undefined],
    ["-5", undefined],
    ["1.5", undefined],
    ["1234567890123456789012345", undefined],
    ["", undefined],
  ])("reads Retry-After %j as %j ms", (value, expected) => {
    const error = apiErrorFromResponse("/x", 503, new Headers({ "retry-after": value }), undefined);

    expect(error.retryAfterMs).toBe(expected);
  });

  it("reads an HTTP-date Retry-After as the time left, and a past one as undefined", () => {
    vi.useFakeTimers({ now: new Date("2026-12-01T10:00:00Z") });

    const later = apiErrorFromResponse("/x", 503, new Headers({ "retry-after": "Tue, 01 Dec 2026 10:00:20 GMT" }), undefined);
    const past = apiErrorFromResponse("/x", 503, new Headers({ "retry-after": "Tue, 01 Dec 2026 09:59:00 GMT" }), undefined);

    expect(later.retryAfterMs).toBe(20_000);
    expect(past.retryAfterMs).toBeUndefined();
  });
});

describe("apiErrorFromThrown", () => {
  it.each([
    [new DOMException("timed out", "TimeoutError"), ApiErrorCode.TIMEOUT, ApiFailure.TIMEOUT, true],
    [new DOMException("aborted", "AbortError"), ApiErrorCode.CANCELLED, ApiFailure.ABORTED, false],
    [new TypeError("fetch failed"), ApiErrorCode.UNAVAILABLE, ApiFailure.NETWORK, true],
  ])("maps %s", (thrown, code, failure, isRetryable) => {
    const error = apiErrorFromThrown("/x", thrown);

    expect(error).toMatchObject({ code, failure, isRetryable, status: undefined });
    expect(error.cause).toBe(thrown);
  });

  it.each([new RangeError("bug"), new DOMException("other", "NotSupportedError"), "a string"])(
    "throws %s again",
    (thrown) => {
      expect(() => apiErrorFromThrown("/x", thrown)).toThrow();
    },
  );
});
