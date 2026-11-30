import { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import { z } from "zod";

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
export const submitFailureSchema = z.object({
  error: z.string(),
  kind: z.enum(SubmitFailureKind),
  success: z.literal(false)
});

export type SubmitFailure = z.infer<typeof submitFailureSchema>;

/** The statuses after which an extraction never changes again, so the status page stops asking. */
export const FINAL_STATUSES: ReadonlyArray<ExtractionStatus> = [
  ExtractionStatus.enum.completed,
  ExtractionStatus.enum.failed,
  ExtractionStatus.enum.cancelled
];

/**
 * What the status page shows of an extraction, served by `GET /api/extractions/[id]`: the API's `ExtractionResponse`
 * without the worker's bookkeeping. `fields` is the form as it was at the submit, so a later edit of the form does not
 * change the Results panel. The API answer is checked by the client already; the poller checks the Studio route's
 * answer with this schema in the browser.
 */
export const extractionViewSchema = ExtractionResponse.pick({
  created_at: true,
  error: true,
  fields: true,
  filename: true,
  id: true,
  missing_required: true,
  result: true,
  status: true,
  template_id: true,
  template_name: true
});

export type ExtractionView = z.infer<typeof extractionViewSchema>;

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
const cancelResultSchema = z.union([
  z.object({ extraction: extractionViewSchema, success: z.literal(true) }),
  z.object({
    error: z.string(),
    extraction: extractionViewSchema,
    kind: z.literal(CancelFailureKind.finished),
    success: z.literal(false)
  }),
  z.object({
    error: z.string(),
    kind: z.enum([CancelFailureKind.notFound, CancelFailureKind.unavailable]),
    success: z.literal(false)
  })
]);

export type CancelResult = z.infer<typeof cancelResultSchema>;
