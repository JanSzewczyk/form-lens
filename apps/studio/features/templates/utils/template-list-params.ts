type SearchParamValue = string | Array<string> | undefined;

/** The API refuses a longer search with a 422, which the list would report as an unavailable API. */
const MAX_SEARCH_LENGTH = 100;

/**
 * The API refuses an offset above 2**31 - 1 with a 422, which the list would report as an unavailable API. With 12 forms
 * per page the last page that keeps `(page - 1) * 12` inside that limit is floor((2**31 - 1) / 12) + 1.
 */
const MAX_PAGE = 178_956_971;

/** The first value of a search parameter that may repeat, or `""` when it is missing. */
export function firstValue(value: SearchParamValue): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

/** `?q` and `?page` of a template list, trimmed and clamped to what the API accepts. */
export function parseTemplateListParams(params: { page?: SearchParamValue; q?: SearchParamValue }) {
  const search = firstValue(params.q).trim().slice(0, MAX_SEARCH_LENGTH);
  const parsedPage = Number.parseInt(firstValue(params.page), 10);
  const page = Number.isSafeInteger(parsedPage) && parsedPage >= 1 ? Math.min(parsedPage, MAX_PAGE) : 1;

  return { page, search };
}
