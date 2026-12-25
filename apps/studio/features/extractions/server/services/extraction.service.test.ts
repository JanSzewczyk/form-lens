import { ApiFailure } from "@form-lens/api-client";
import { getGetExtractionMockHandler } from "@form-lens/api-client/mocks/extractions";
import { getExtractionResponseMock } from "@form-lens/api-client/mocks/model";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { describe, expect, test } from "vitest";

import { apiUrl, HttpResponse, http, onlyFor, problem, server } from "~/tests/unit/msw/server";

import { getExtraction, isExtractionId } from "./extraction.service";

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
