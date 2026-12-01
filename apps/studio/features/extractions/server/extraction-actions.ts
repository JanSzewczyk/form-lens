"use server";

import { ApiFailure } from "@form-lens/api-client";
import {
  cancelExtraction as cancelExtractionRequest,
  createExtraction
} from "@form-lens/api-client/client/extractions";
import { redirect } from "next/navigation";
import { z } from "zod";
import { maxUploadMb } from "~/data/env/server";
import { CancelFailureKind, type CancelResult, type SubmitFailure } from "~/features/extractions/schemas/extraction";
import { loadExtraction } from "~/features/extractions/server/load-extraction";
import {
  mapExtractionProblem,
  mapExtractionUnreachable,
  mapInvalidFile
} from "~/features/extractions/server/map-extraction-error";
import { checkFile } from "~/features/extractions/utils/accepted-file";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "extractions-actions" });

/** The file crosses the network twice (browser to Studio, Studio to API), so the API gets longer than a plain call. */
const REQUEST_TIMEOUT_MS = 60_000;

const submitInputSchema = z.object({
  file: z.instanceof(File, { message: "Choose a file to analyse." }),
  templateId: z.uuid()
});

type Submitted = { extractionId: string } | { failure: SubmitFailure };

/** Sends the document to the API. It never throws, so the `redirect` that follows stays outside any `try`. */
async function sendDocument(templateId: string, file: File): Promise<Submitted> {
  const [error, extraction] = await createExtraction(
    { file, template_id: templateId },
    { timeoutMs: REQUEST_TIMEOUT_MS }
  );
  if (!error) {
    return { extractionId: extraction.id };
  }
  if (error.failure === ApiFailure.HTTP) {
    log
      .withMetadata({ ...error.logContext, operation: "submitExtraction", templateId })
      .warn("Extraction request refused");
    return { failure: mapExtractionProblem(error.status ?? 0, error.problem, error.retryAfterMs) };
  }
  log
    .withError(error)
    .withMetadata({ ...error.logContext, operation: "submitExtraction", templateId })
    .error("Extraction request failed");
  return { failure: mapExtractionUnreachable() };
}

/**
 * Queues the chosen file to be read against the template and opens its status page. The file is checked again here,
 * since anyone can post to the action without going through the drop zone.
 */
export async function submitExtraction(
  templateId: string,
  _previous: SubmitFailure | null,
  formData: FormData
): Promise<SubmitFailure> {
  const parsed = submitInputSchema.safeParse({ file: formData.get("file"), templateId });
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return issue?.path[0] === "templateId"
      ? mapExtractionProblem(404, undefined, undefined)
      : mapInvalidFile(issue?.message ?? "Choose a file to analyse.");
  }

  const refusal = checkFile(parsed.data.file, maxUploadMb);
  if (refusal !== null) {
    return mapInvalidFile(refusal);
  }

  const submitted = await sendDocument(parsed.data.templateId, parsed.data.file);
  if ("failure" in submitted) {
    return submitted.failure;
  }

  log
    .withMetadata({ extractionId: submitted.extractionId, operation: "submitExtraction", templateId })
    .info("Extraction created");
  redirect(`/jobs/${submitted.extractionId}`);
}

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
  const current = await loadExtraction(extractionId);
  if (current.status === "found") {
    return {
      error: CANCEL_MESSAGE.finished,
      extraction: current.extraction,
      kind: CancelFailureKind.finished,
      success: false
    };
  }
  return current.status === "not-found" ? cancelNotFound : cancelUnavailable;
}

/**
 * Stops an unfinished extraction. A 409 means it ended first (the cancel raced completion), so the answer carries its
 * final state instead. It never throws; the page shows the returned message as it is.
 */
export async function cancelExtraction(extractionId: string): Promise<CancelResult> {
  if (!z.uuid().safeParse(extractionId).success) {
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
  /** 409: the extraction ended before the cancel arrived; the page shows its final state instead. */
  if (error.isConflict) {
    return await finishedBeforeCancel(extractionId);
  }
  return error.isNotFound || error.status === 422 ? cancelNotFound : cancelUnavailable;
}
