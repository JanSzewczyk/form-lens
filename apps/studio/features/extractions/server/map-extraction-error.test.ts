import { describe, expect, test as it } from "vitest";

import { mapExtractionProblem, mapExtractionUnreachable } from "./map-extraction-error";

describe("mapExtractionProblem", () => {
  it.each([400, 413, 415, 422])("shows the API's message at the drop zone for a %d (AC15)", (status) => {
    expect(mapExtractionProblem(status, { detail: "The file is empty.", status, title: "Bad" }, undefined)).toEqual({
      error: "The file is empty.",
      kind: "file",
      success: false
    });
  });

  it("falls back to its own message when the refusal has no detail", () => {
    expect(mapExtractionProblem(413, undefined, undefined)).toEqual({
      error: "The file is too large for the API.",
      kind: "file",
      success: false
    });
    expect(mapExtractionProblem(415, { status: 415, title: "Unsupported" }, undefined).error).toBe(
      "The API did not accept this file."
    );
  });

  it("says the form is gone for a 404 (AC16)", () => {
    expect(mapExtractionProblem(404, { status: 404, title: "Not found" }, undefined)).toEqual({
      error: "This form no longer exists. It may have been deleted elsewhere. Choose another form.",
      kind: "form-gone",
      success: false
    });
  });

  it("asks to try again in N seconds for a 503 with Retry-After (AC17)", () => {
    const result = mapExtractionProblem(503, undefined, 30_000);

    expect(result).toEqual({
      error: "FormLens is busy reading other documents. Try again in 30 s.",
      kind: "busy",
      success: false
    });
  });

  it("rounds a part of a second up, so it never asks to try again too early", () => {
    expect(mapExtractionProblem(503, undefined, 1500).error).toBe(
      "FormLens is busy reading other documents. Try again in 2 s."
    );
  });

  it("asks to try again in a moment for a 503 without a usable Retry-After", () => {
    expect(mapExtractionProblem(503, undefined, undefined)).toEqual({
      error: "FormLens is busy reading other documents. Try again in a moment.",
      kind: "busy",
      success: false
    });
  });

  it("reads any other status as an unavailable API, without its text (AC18)", () => {
    expect(mapExtractionProblem(500, { detail: "Traceback: db locked", status: 500, title: "x" }, undefined)).toEqual({
      error: "The API is unavailable. Your form and file were kept, try again in a moment.",
      kind: "unavailable",
      success: false
    });
  });
});

describe("mapExtractionUnreachable", () => {
  it("gives the generic error (AC18)", () => {
    expect(mapExtractionUnreachable().kind).toBe("unavailable");
  });
});
