"use server";

import { ApiFailure } from "@form-lens/api-client";
import { cancelExtraction as cancelExtractionRequest } from "@form-lens/api-client/client/extractions";

import { getExtraction, isExtractionId } from "~/features/extractions/server/services/extraction.service";
import { CancelFailureKind, type CancelResult } from "~/features/extractions/types/extraction-action-result";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "extractions-actions" });

const CANCEL_MESSAGE = {
  finished: "The extraction ended before it could be cancelled.",
  notFound: "This extraction no longer exists. Its result may have expired.",
  unavailable: "The job could not be cancelled: the API is unavailable. Try again in a moment."
} as const;

const cancelNotFound: CancelResult = {
  error: CANCEL_MESSAGE.notFound,
  kind: CancelFailureKind.notFound,
  success: false
};

const cancelUnavailable: CancelResult = {
  error: CANCEL_MESSAGE.unavailable,
  kind: CancelFailureKind.unavailable,
  success: false
};

/** The cancel was refused because the extraction already ended: its final state, read again, is what the page shows. */
async function finishedBeforeCancel(extractionId: string): Promise<CancelResult> {
  const [error, extraction] = await getExtraction(extractionId);
  if (!error) {
    return { error: CANCEL_MESSAGE.finished, extraction, kind: CancelFailureKind.finished, success: false };
  }
  const metadata = { ...error.logContext, extractionId, operation: "cancelExtraction" };
  if (error.isNotFound || error.isValidation) {
    log.withMetadata(metadata).warn("Cancelled extraction no longer exists");
    return cancelNotFound;
  }
  log.withError(error).withMetadata(metadata).error("Cancelled extraction could not be read again");
  return cancelUnavailable;
}

/**
 * Stops an unfinished extraction. A 409 means it ended first (the cancel raced completion), so the answer carries its
 * final state instead. It never throws; the page shows the returned message as it is.
 */
export async function cancelExtraction(extractionId: string): Promise<CancelResult> {
  if (!isExtractionId(extractionId)) {
    return cancelNotFound;
  }

  const [error, extraction] = await cancelExtractionRequest(extractionId);
  if (!error) {
    log.withMetadata({ extractionId, operation: "cancelExtraction" }).info("Extraction cancelled");
    return { extraction, success: true };
  }
  const metadata = { ...error.logContext, extractionId, operation: "cancelExtraction" };
  if (error.failure !== ApiFailure.HTTP) {
    log.withError(error).withMetadata(metadata).error("Extraction cancel failed");
    return cancelUnavailable;
  }
  log.withMetadata(metadata).warn("Extraction cancel refused");
  if (error.isConflict) {
    return await finishedBeforeCancel(extractionId);
  }
  return error.isNotFound || error.isValidation ? cancelNotFound : cancelUnavailable;
}
