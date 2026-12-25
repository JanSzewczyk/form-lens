import { ApiError, ApiErrorCode, ApiFailure } from "@form-lens/api-client";
import type { ProblemDetail } from "@form-lens/api-client/schemas/problem-detail";
import { describe, expect, test } from "vitest";

import { mapExtractionFailure, mapFormGone } from "./map-extraction-failure";

/** A refusal of the API as the client reports it. */
function httpError(status: number, problem: ProblemDetail | undefined, retryAfterMs: number | undefined): ApiError {
  return new ApiError(ApiErrorCode.EXTERNAL_API, "refused", false, {
    failure: ApiFailure.HTTP,
    problem,
    retryAfterMs,
    status
  });
}

describe("mapExtractionFailure", () => {
  test.each([400, 413, 415, 422])("shows the API's message at the drop zone for a %d (AC15)", (status) => {
    expect(
      mapExtractionFailure(httpError(status, { detail: "The file is empty.", status, title: "Bad" }, undefined))
    ).toEqual({
      error: "The file is empty.",
      kind: "file",
      success: false
    });
  });

  test("falls back to its own message when the refusal has no detail", () => {
    expect(mapExtractionFailure(httpError(413, undefined, undefined))).toEqual({
      error: "The file is too large for the API.",
      kind: "file",
      success: false
    });
    expect(mapExtractionFailure(httpError(415, { status: 415, title: "Unsupported" }, undefined)).error).toBe(
      "The API did not accept this file."
    );
  });

  test("says the form is gone for a 404 (AC16)", () => {
    expect(mapExtractionFailure(httpError(404, { status: 404, title: "Not found" }, undefined))).toEqual({
      error: "This form no longer exists. It may have been deleted elsewhere. Choose another form.",
      kind: "form-gone",
      success: false
    });
  });

  test("asks to try again in N seconds for a 503 with Retry-After (AC17)", () => {
    const result = mapExtractionFailure(httpError(503, undefined, 30_000));

    expect(result).toEqual({
      error: "FormLens is busy reading other documents. Try again in 30 s.",
      kind: "busy",
      success: false
    });
  });

  test("rounds a part of a second up, so it never asks to try again too early", () => {
    expect(mapExtractionFailure(httpError(503, undefined, 1500)).error).toBe(
      "FormLens is busy reading other documents. Try again in 2 s."
    );
  });

  test("asks to try again in a moment for a 503 without a usable Retry-After", () => {
    expect(mapExtractionFailure(httpError(503, undefined, undefined))).toEqual({
      error: "FormLens is busy reading other documents. Try again in a moment.",
      kind: "busy",
      success: false
    });
  });

  test("reads any other status as an unavailable API, without its text (AC18)", () => {
    expect(
      mapExtractionFailure(httpError(500, { detail: "Traceback: db locked", status: 500, title: "x" }, undefined))
    ).toEqual({
      error: "The API is unavailable. Your form and file were kept, try again in a moment.",
      kind: "unavailable",
      success: false
    });
  });
});

describe("mapExtractionFailure without an HTTP answer", () => {
  test.each([ApiFailure.NETWORK, ApiFailure.TIMEOUT, ApiFailure.CONTRACT])(
    "gives the generic error for a %s failure (AC18)",
    (failure) => {
      const error = new ApiError(ApiErrorCode.UNAVAILABLE, "down", true, { failure });

      expect(mapExtractionFailure(error).kind).toBe("unavailable");
    }
  );
});

describe("mapFormGone", () => {
  test("says the form is gone", () => {
    expect(mapFormGone().kind).toBe("form-gone");
  });
});
