import "server-only";

import { ApiFailure } from "@form-lens/api-client";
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

/** An id that is not a UUID cannot name a template, so it is answered "not found" without a request. */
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
  const [error, template] = await getTemplate(id);
  if (!error) {
    return { status: "found", template };
  }
  /** The API answers 422 for an id it cannot read: for the user that is no such form either. */
  if (error.isNotFound || error.status === 422) {
    log.withMetadata({ ...error.logContext, templateId: id }).warn("Template not found");
    return { status: "not-found" };
  }
  log
    .withError(error)
    .withMetadata({ ...error.logContext, templateId: id })
    .warn("Template request failed");
  return { reason: reasonOf(error.failure), status: "unavailable" };
});

function reasonOf(failure: ApiFailure): string {
  if (failure === ApiFailure.CONTRACT) {
    return "The FormLens API answered with an unexpected template.";
  }
  if (failure === ApiFailure.HTTP) {
    return "The FormLens API refused the request.";
  }
  return "The FormLens API does not answer.";
}
