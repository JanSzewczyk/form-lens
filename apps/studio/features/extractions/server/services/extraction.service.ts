import "server-only";

import { ApiError, ApiErrorCode, ApiFailure, type ApiResult } from "@form-lens/api-client";
import {
  getExtraction as getExtractionRequest,
  listExtractions as listExtractionsRequest
} from "@form-lens/api-client/client/extractions";
import type { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import type { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import * as React from "react";
import { z } from "zod";

import { JOB_PAGE_SIZE, type JobOrder, type JobSort } from "~/features/extractions/utils/job-list-params";

const extractionIdSchema = z.uuid();

/** A stalled API must not leave the list page loading; same limit as the other list pages. */
const LIST_TIMEOUT_MS = 3000;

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

/** One page of extractions, filtered and sorted by the API. The caller decides what a failure means and logs it. */
export async function listExtractions({
  page,
  status,
  templateId,
  sort,
  order
}: {
  page: number;
  status: Array<ExtractionStatus>;
  templateId: string | null;
  sort: JobSort;
  order: JobOrder;
}): Promise<ApiResult<{ items: Array<ExtractionResponse>; total: number }>> {
  return listExtractionsRequest(
    {
      limit: JOB_PAGE_SIZE,
      offset: (page - 1) * JOB_PAGE_SIZE,
      order,
      sort,
      status: status.length > 0 ? status : undefined,
      template_id: templateId ?? undefined
    },
    { timeoutMs: LIST_TIMEOUT_MS }
  );
}
