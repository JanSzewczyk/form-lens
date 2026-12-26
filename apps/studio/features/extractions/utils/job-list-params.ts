import { ExtractionSort } from "@form-lens/api-client/schemas/extraction-sort";
import { ExtractionStatus } from "@form-lens/api-client/schemas/extraction-status";
import {
  listExtractionsParamsOffsetMax,
  listExtractionsParamsOrderDefault,
  listExtractionsParamsSortDefault
} from "@form-lens/api-client/schemas/list-extractions-params";
import { SortOrder } from "@form-lens/api-client/schemas/sort-order";

import { isTemplateId } from "~/features/templates/utils/template-id";
import { firstValue } from "~/features/templates/utils/template-list-params";

/** Jobs per page of the list. */
export const JOB_PAGE_SIZE = 20;

/** The API refuses an offset above its limit with a 422, which the list would report as an unavailable API. */
const MAX_PAGE = Math.floor(listExtractionsParamsOffsetMax / JOB_PAGE_SIZE) + 1;

export type JobSort = ExtractionSort;

export type JobOrder = SortOrder;

export type JobListParams = {
  page: number;
  status: Array<ExtractionStatus>;
  templateId: string | null;
  sort: JobSort;
  order: JobOrder;
};

/** The known statuses among `values`, once each, in the order of the API's enum. */
function knownStatuses(values: Array<string>): Array<ExtractionStatus> {
  return ExtractionStatus.options.filter((status) => values.includes(status));
}

/**
 * `?page`, repeated `?status`, `?form`, `?sort` and `?order` of the jobs list. A value the API would refuse falls back to
 * its default; a page past the offset limit is clamped to the last one the API accepts.
 */
export function parseJobListParams(searchParams: Record<string, string | Array<string> | undefined>): JobListParams {
  const parsedPage = Number.parseInt(firstValue(searchParams.page), 10);
  const templateId = firstValue(searchParams.form);
  const sort = ExtractionSort.safeParse(firstValue(searchParams.sort));
  const order = SortOrder.safeParse(firstValue(searchParams.order));

  return {
    order: order.success ? order.data : listExtractionsParamsOrderDefault,
    page: Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? Math.min(parsedPage, MAX_PAGE) : 1,
    sort: sort.success ? sort.data : listExtractionsParamsSortDefault,
    status: knownStatuses([searchParams.status ?? []].flat()),
    /** In the API's spelling, so it matches the id of a form option. */
    templateId: isTemplateId(templateId) ? templateId.toLowerCase() : null
  };
}

/** The query of the filters and the sort, without the page; defaults are left out. */
function filterAndSortQuery({ status, templateId, sort, order }: JobListParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const value of knownStatuses(status)) {
    query.append("status", value);
  }
  if (templateId !== null) {
    query.set("form", templateId);
  }
  if (sort !== listExtractionsParamsSortDefault) {
    query.set("sort", sort);
  }
  if (order !== listExtractionsParamsOrderDefault) {
    query.set("order", order);
  }
  return query;
}

/** The link to the list with `patch` applied. A change of a filter or of the sort goes back to page 1. */
export function jobListHref(params: JobListParams, patch: Partial<JobListParams>): string {
  const next = { ...params, ...patch };
  const query = filterAndSortQuery(next);
  const isSameList = query.toString() === filterAndSortQuery(params).toString();

  if (isSameList && next.page > 1) {
    query.set("page", String(next.page));
  }
  return query.size > 0 ? `/jobs?${query}` : "/jobs";
}
