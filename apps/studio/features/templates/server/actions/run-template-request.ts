import "server-only";

import { ApiFailure, type ApiResult } from "@form-lens/api-client";

import { mapTemplateFailure } from "~/features/templates/server/actions/map-template-failure";
import type { TemplateActionFailure } from "~/features/templates/types/template-action-result";
import { createLogger } from "~/lib/logger";

const log = createLogger({ module: "templates-actions" });

/** Where a template action sends the user after it succeeds. */
export const FORMS_PATH = "/forms";

/**
 * Runs one API call of a template action. `undefined` is success; a failure is logged once and mapped for the user. It
 * never throws, so the `redirect` that follows can stay outside any `try`.
 */
export async function runTemplateRequest(
  operation: string,
  request: Promise<ApiResult<unknown>>
): Promise<TemplateActionFailure | undefined> {
  const [error] = await request;
  if (!error) {
    return undefined;
  }
  if (error.failure === ApiFailure.HTTP) {
    log.withMetadata({ ...error.logContext, operation }).warn("Template request refused");
  } else {
    log
      .withError(error)
      .withMetadata({ ...error.logContext, operation })
      .error("Template request failed");
  }
  return mapTemplateFailure(error);
}
