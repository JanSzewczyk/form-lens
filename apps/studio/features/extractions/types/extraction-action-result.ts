import type { ExtractionView } from "~/features/extractions/schemas/extraction";

export const SubmitFailureKind = {
  /** The API's queue is full; the message says when to try again. */
  busy: "busy",
  /** The file was refused (by the Studio's own check or by the API): the message belongs at the drop zone. */
  file: "file",
  /** The selected form no longer exists. */
  formGone: "form-gone",
  /** The API did not answer, or answered something unexpected. */
  unavailable: "unavailable"
} as const;

export type SubmitFailureKind = (typeof SubmitFailureKind)[keyof typeof SubmitFailureKind];

/**
 * What `submitExtraction` returns. Success never comes back as a value: the action redirects to the status page, so
 * the only answer the form receives is a failure, with the form and the file still chosen in the browser.
 */
export type SubmitFailure = { error: string; kind: SubmitFailureKind; success: false };

export const CancelFailureKind = {
  /** The extraction ended before the cancel reached it; `extraction` is its final state. */
  finished: "finished",
  /** The extraction no longer exists, for example its result expired. */
  notFound: "not-found",
  /** The API did not answer, or answered something unexpected. */
  unavailable: "unavailable"
} as const;

export type CancelFailureKind = (typeof CancelFailureKind)[keyof typeof CancelFailureKind];

/** What `cancelExtraction` returns: the cancelled extraction, or why it was not cancelled. */
export type CancelResult =
  | { extraction: ExtractionView; success: true }
  | { error: string; extraction: ExtractionView; kind: typeof CancelFailureKind.finished; success: false }
  | { error: string; kind: Extract<CancelFailureKind, "not-found" | "unavailable">; success: false };
