import "server-only";

import { type ApiError, ApiFailure } from "@form-lens/api-client";
import type { ProblemDetail } from "@form-lens/api-client/schemas/problem-detail";

import { type SubmitFailure, SubmitFailureKind } from "~/features/extractions/types/extraction-action-result";

const MESSAGE = {
  busy: "FormLens is busy reading other documents. Try again in a moment.",
  fileRefused: "The API did not accept this file.",
  formGone: "This form no longer exists. It may have been deleted elsewhere. Choose another form.",
  tooLarge: "The file is too large for the API.",
  unavailable: "The API is unavailable. Your form and file were kept, try again in a moment."
} as const;

/** The statuses with which the API refuses the file itself (empty, too large, unsupported type, unreadable request). */
const FILE_STATUSES: ReadonlyArray<number> = [400, 413, 415, 422];

function failure(kind: SubmitFailureKind, error: string): SubmitFailure {
  return { error, kind, success: false };
}

/** The user's view of a failed submit. A call that got no HTTP answer means the API is unavailable. */
export function mapExtractionFailure(error: ApiError): SubmitFailure {
  if (error.failure !== ApiFailure.HTTP || error.status === undefined) {
    return failure(SubmitFailureKind.unavailable, MESSAGE.unavailable);
  }
  return mapRefusal(error.status, error.problem, error.retryAfterMs);
}

/** The selected form no longer exists, or its id could not name one. */
export function mapFormGone(): SubmitFailure {
  return failure(SubmitFailureKind.formGone, MESSAGE.formGone);
}

/**
 * The user's view of an answer the API refused when a document was submitted. The API's `detail` is written for the
 * person who sent the file (for example "The file is empty."), so it is shown for a refused file.
 */
function mapRefusal(
  status: number,
  problem: ProblemDetail | undefined,
  retryAfterMs: number | undefined
): SubmitFailure {
  if (FILE_STATUSES.includes(status)) {
    return failure(
      SubmitFailureKind.file,
      problem?.detail || (status === 413 ? MESSAGE.tooLarge : MESSAGE.fileRefused)
    );
  }
  if (status === 404) {
    return mapFormGone();
  }
  if (status === 503) {
    const seconds = retryAfterMs === undefined ? undefined : Math.ceil(retryAfterMs / 1000);
    return failure(
      SubmitFailureKind.busy,
      seconds === undefined ? MESSAGE.busy : `FormLens is busy reading other documents. Try again in ${seconds} s.`
    );
  }
  return failure(SubmitFailureKind.unavailable, MESSAGE.unavailable);
}

/** The Studio's own check refused the input; only a request that did not come from the upload form gets here. */
export function mapInvalidFile(message: string): SubmitFailure {
  return failure(SubmitFailureKind.file, message);
}
