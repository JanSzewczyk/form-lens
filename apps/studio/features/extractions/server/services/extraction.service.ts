import "server-only";

import { ApiError, ApiErrorCode, ApiFailure, type ApiResult } from "@form-lens/api-client";
import { getExtraction as getExtractionRequest } from "@form-lens/api-client/client/extractions";
import type { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import * as React from "react";
import { z } from "zod";

const extractionIdSchema = z.uuid();

/** Whether a route or form value can name an extraction: the API ids are UUIDs. */
export function isExtractionId(id: string): boolean {
  return extractionIdSchema.safeParse(id).success;
}

/**
 * One extraction. An id that is not a UUID is answered as not found without a request. Cached per request, so
 * `generateMetadata` and the page share one call. The caller decides what a failure means and logs it.
 */
export const getExtraction = React.cache(async function getExtraction(
  id: string
): Promise<ApiResult<ExtractionResponse>> {
  if (!isExtractionId(id)) {
    return [
      new ApiError(ApiErrorCode.NOT_FOUND, "Not an extraction id; nothing was sent.", false, {
        failure: ApiFailure.REFUSED
      }),
      null
    ];
  }
  return getExtractionRequest(id);
});
