import "server-only";

import { getExtraction } from "@form-lens/api-client/client/extractions";
import * as React from "react";
import { z } from "zod";
import type { ExtractionView } from "~/features/extractions/schemas/extraction";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "extractions-load-extraction" });

export const ExtractionResultStatus = {
  found: "found",
  notFound: "not-found",
  unreachable: "unreachable"
} as const;

export type ExtractionResult =
  | { status: typeof ExtractionResultStatus.found; extraction: ExtractionView }
  | { status: typeof ExtractionResultStatus.notFound }
  | { status: typeof ExtractionResultStatus.unreachable };

const idSchema = z.uuid();

/**
 * One extraction, as the status page shows it. The API answers 404 for an unknown id and for one whose result
 * expired, so both are "not found". An id that is not a UUID is never sent: it could not name an extraction. A down API or an answer of another shape (the client checks
 * the body against the API contract) is a result too, never a throw.
 */
export const loadExtraction = React.cache(async function loadExtraction(id: string): Promise<ExtractionResult> {
  if (!idSchema.safeParse(id).success) {
    return { status: ExtractionResultStatus.notFound };
  }
  const [error, extraction] = await getExtraction(id);
  if (!error) {
    return { extraction, status: ExtractionResultStatus.found };
  }
  /** The API answers 422 for an id it cannot read: for the user that is no such extraction either. */
  if (error.isNotFound || error.status === 422) {
    log.withMetadata({ ...error.logContext, extractionId: id }).warn("Extraction not found");
    return { status: ExtractionResultStatus.notFound };
  }
  log
    .withError(error)
    .withMetadata({ ...error.logContext, extractionId: id })
    .warn("Extraction request failed");
  return { status: ExtractionResultStatus.unreachable };
});
