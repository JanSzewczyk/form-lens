import "server-only";

import { ApiResponseValidationError } from "@form-lens/api-client";
import { getTemplate } from "@form-lens/api-client/client/templates";
import type { TemplateResponse } from "@form-lens/api-client/schemas/template-response";
import * as React from "react";
import { z } from "zod";

import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "templates-load-template" });

export type TemplateResult =
  | { status: "found"; template: TemplateResponse }
  | { status: "not-found" }
  | { status: "unavailable"; reason: string };

const templateIdSchema = z.uuid();

/**
 * An id that is not a UUID cannot name a template. It must never reach the API: the generated client puts it into the
 * path as it is, so `../extractions` would call another endpoint.
 */
export function isTemplateId(id: string): boolean {
  return templateIdSchema.safeParse(id).success;
}

/**
 * One template. A missing template is a result, and so is an id that cannot be a template id (never sent; the API would
 * answer 422), since both mean "there is no such form". A down API, or an answer of another shape (the client checks
 * the body against the API contract), is a result too, never a throw.
 */
export const loadTemplate = React.cache(async function loadTemplate(id: string): Promise<TemplateResult> {
  if (!isTemplateId(id)) {
    return { status: "not-found" };
  }
  try {
    const response = await getTemplate(id, { cache: "no-store", signal: AbortSignal.timeout(10_000) });

    if (response.status === 200) {
      return { status: "found", template: response.data };
    }
    /** The documented statuses are 404 and 422, but a proxy or a crash can answer anything; read it as a plain answer. */
    const answer: { data: unknown; status: number } = response;
    if (answer.status === 404 || answer.status === 422) {
      log.withMetadata({ statusCode: answer.status, templateId: id }).warn("Template not found");
      return { status: "not-found" };
    }
    log.withMetadata({ problem: answer.data, statusCode: answer.status }).warn("Template request refused");
    return { reason: "The FormLens API refused the request.", status: "unavailable" };
  } catch (error) {
    if (error instanceof ApiResponseValidationError) {
      log.withMetadata({ templateId: id }).warn("Template answer has an unexpected shape");
      return { reason: "The FormLens API answered with an unexpected template.", status: "unavailable" };
    }
    log.withError(error).warn("Template request failed");
    return { reason: "The FormLens API does not answer.", status: "unavailable" };
  }
});
