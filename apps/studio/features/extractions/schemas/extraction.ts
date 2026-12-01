import { ExtractionResponse } from "@form-lens/api-client/schemas/extraction-response";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import type { z } from "zod";

/** The statuses after which an extraction never changes again, so the status page stops asking. */
export const FINAL_STATUSES: ReadonlyArray<ExtractionStatus> = [
  ExtractionStatus.enum.completed,
  ExtractionStatus.enum.failed,
  ExtractionStatus.enum.cancelled
];

/**
 * What the status page reads of an extraction: the API's `ExtractionResponse` without the worker's bookkeeping. `fields`
 * is the form as it was at the submit, so a later edit of the form does not change the Results panel. The server passes
 * the API answer on as the client checked it; the poller checks the answer of `GET /api/extractions/[id]` with this
 * schema in the browser.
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
