import "server-only";

import { ApiError, ApiErrorCode, ApiFailure, type ApiResult } from "@form-lens/api-client";
import {
  getTemplate as getTemplateRequest,
  listTemplates as listTemplatesRequest
} from "@form-lens/api-client/client/templates";
import { listTemplatesParamsLimitOneMax } from "@form-lens/api-client/schemas/list-templates-params";
import type { TemplatePage } from "@form-lens/api-client/schemas/template-page";
import type { TemplateResponse } from "@form-lens/api-client/schemas/template-response";
import * as React from "react";

import { isTemplateId } from "~/features/templates/utils/template-id";

/** Forms per page of a template list. */
export const TEMPLATE_PAGE_SIZE = 12;

/** A stalled API must not leave a list page on its loading skeleton; same limit as the health check. */
const LIST_TIMEOUT_MS = 3000;

/** The answer for an id that cannot name a template: "not found", without a request. */
function notATemplateId(): [ApiError, null] {
  return [
    new ApiError(ApiErrorCode.NOT_FOUND, "Not a template id; nothing was sent.", false, {
      failure: ApiFailure.REFUSED
    }),
    null
  ];
}

/**
 * One template. An id that is not a UUID is answered as not found without a request. Cached per request, so
 * `generateMetadata` and the page share one call. The caller decides what a failure means and logs it.
 */
export const getTemplate = React.cache(async function getTemplate(id: string): Promise<ApiResult<TemplateResponse>> {
  if (!isTemplateId(id)) {
    return notATemplateId();
  }
  return getTemplateRequest(id);
});

/**
 * One page of templates, optionally filtered by name; a blank search is no search. The caller decides what a failure
 * means and logs it.
 */
export async function listTemplates({
  page,
  search
}: {
  page: number;
  search: string;
}): Promise<ApiResult<TemplatePage>> {
  const term = search.trim();
  return listTemplatesRequest(
    { limit: TEMPLATE_PAGE_SIZE, offset: (page - 1) * TEMPLATE_PAGE_SIZE, search: term === "" ? undefined : term },
    { timeoutMs: LIST_TIMEOUT_MS }
  );
}

/**
 * The id and name of one form, within the limit of a list page: a list filtered by a form that is not among its options
 * waits for this. The id is the API's spelling of it. The caller decides what a failure means and logs it.
 */
export async function getFormOption(id: string): Promise<ApiResult<{ id: string; name: string }>> {
  if (!isTemplateId(id)) {
    return notATemplateId();
  }
  const [error, template] = await getTemplateRequest(id, { timeoutMs: LIST_TIMEOUT_MS });
  if (error) {
    return [error, null];
  }
  return [null, { id: template.id, name: template.name }];
}

/**
 * The id and name of the forms a list can be filtered by. Only as many as one request returns, so a further form is
 * not among them (see `getFormOption`). The caller decides what a failure means and logs it.
 */
export async function listFormOptions(): Promise<ApiResult<Array<{ id: string; name: string }>>> {
  const [error, page] = await listTemplatesRequest(
    { limit: listTemplatesParamsLimitOneMax },
    { timeoutMs: LIST_TIMEOUT_MS }
  );
  if (error) {
    return [error, null];
  }
  return [null, page.items.map(({ id, name }) => ({ id, name }))];
}
