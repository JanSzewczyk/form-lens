# Feature: Jobs List In Studio

**Branch:** feature/jobs-list
**Status:** planned  <!-- draft → clarified → planned → in-progress → done; each /sdd command advances it -->
**Type:** feat  <!-- feat | fix | chore | refactor | docs -->
**Size:** L  <!-- S | M | L: how much research and plan review /sdd:clarify and /sdd:tasks run -->
**Owner:** JanSzewczyk
**Created:** 2026-12-17

---

## Summary (business)

<!-- What problem are we solving and for whom. DO NOT write HOW. -->

Studio users can see all their extraction jobs in one filterable, paged list and open any of them, replacing the "coming soon" Jobs placeholder.

## User stories

- As a **Studio user**, I want **one table of all my extraction jobs, newest first**, so that **I can find a job without keeping its id**.
- As a **Studio user**, I want **to filter jobs by status and by form**, so that **I can see what is still running or failed, or review one form's documents**.
- As a **Studio user**, I want **to sort the table by a column and move between pages**, so that **I can find the oldest, the longest-waiting or a given file quickly in a long history**.
- As a **Studio user**, I want **to see a running job's status change without reloading**, so that **I know when it finishes**.

## Functional requirements

- [ ] FR1: `/jobs` shows a table of jobs from `GET /v1/extractions` instead of the "not available yet" placeholder; columns: file name, form name, status, submitted, finished.
- [ ] FR2: A row opens the job at `/jobs/[id]`; the breadcrumb reads "Jobs".
- [ ] FR3: Paging: a fixed page size of 20 rows, previous / next controls, the current position and the total; the page is kept in the URL.
- [ ] FR4: Filters: status (multi-select, OR) and form (one); both are kept in the URL, combine with AND and reset the page to the first.
- [ ] FR5: Sorting: the user sorts by the file name, form name, status, submitted or finished column; clicking a column header cycles ascending → descending; one sort column at a time; the sort is kept in the URL, applies across all pages (not only the visible one) and resets the page to the first. Default: submitted, descending.
- [ ] FR6: The API supports sorting: `GET /v1/extractions` accepts `sort` (`filename`, `template_name`, `status`, `created_at`, `finished_at`) and `order` (`asc` / `desc`). Without them the order is `created_at` descending. Status sorts alphabetically by its value. Rows with an empty value (no file name, not finished) come last in both directions. Ties break by a stable key so pages do not overlap or skip rows. Sorting combines with `status`, `template_id`, `limit` and `offset`, and `total` is unaffected.
- [ ] FR7: Invalid sort field or direction → 422 Problem Details; the route stays documented in OpenAPI and the generated `@form-lens/api-client` is regenerated.
- [ ] FR8: Empty list (no jobs, or no match for the filters) and a failed list request each show their own state; the filtered-empty state offers clearing the filters.
- [ ] FR9: While the visible page has an unfinished job, the table refreshes on an interval and pauses when the tab is hidden; the refresh keeps the current page, filters and sort.
- [ ] FR10: A job with no file name or no finish time shows a placeholder, not a blank cell.

## Acceptance criteria

<!-- Concrete, measurable. Each AC maps to one test. Ids are stable: never renumber or reuse one. -->

- [ ] AC1: given stored jobs → `/jobs` shows one row per job on the page with file name, form name, status, submitted and finished, newest first — verified by a Studio page test with a mocked list.
- [ ] AC2: given a row → activating it opens `/jobs/[id]` of that job — verified by a Studio component test of the row link.
- [ ] AC3: given more jobs than one page → next / previous change the rows and the position, and the URL carries the page; reloading the URL shows the same page — verified by a Studio page test with URL params.
- [ ] AC4: given the first page → "previous" is disabled; given the last page → "next" is disabled — verified by a Studio component test of the pager.
- [ ] AC5: given `status` filter values `pending` and `running` → only those jobs are listed, and the total counts only them — verified by a Studio params test and an API test with repeated `status`.
- [ ] AC6: given a form filter → only that form's jobs are listed; combined with a status filter, both apply — verified by a Studio params test and an API test with `template_id`.
- [ ] AC7: given a changed filter on page 3 → the list returns to page 1 — verified by a Studio params test of the filter links.
- [ ] AC8: given a click on the "File name" header → rows are ordered by file name ascending across all pages, the header shows the direction, and the URL carries the sort; a second click → descending — verified by a Studio component test of the header link and `aria-sort`.
- [ ] AC9: given each sortable column (file name, form name, status, submitted, finished) → the rows come back ordered by it in both directions — verified by an API repository contract test per column and direction.
- [ ] AC10: given a sort change on page 3 → the list returns to page 1 — verified by a Studio params test of the sort links.
- [ ] AC11: given a sort and filters together → the rows are filtered, then sorted, and the total matches the filter — verified by an API test combining `status`, `template_id` and `sort`.
- [ ] AC12: given `GET /v1/extractions?sort=filename&order=asc` → 200, items ordered by file name ascending, `total` unchanged by the sort — verified by an API test of `GET /v1/extractions`.
- [ ] AC13: given jobs with equal sort values spanning two pages → no job appears on both pages and none is missing — verified by an API repository contract test with equal values across two pages.
- [ ] AC14: given `sort=unknown` or `order=sideways` → 422 Problem Details — verified by an API parametrized 422 test.
- [ ] AC15: given no sort parameters → the order is `created_at` descending, as before this feature — verified by the existing API ordering tests, unchanged.
- [ ] AC16: given no jobs → an empty state; given filters that match nothing → a "no match" state with a way to clear the filters — verified by a Studio component test and a story.
- [ ] AC17: given the list request fails → an error state with a retry; the filters and sort stay — verified by a Studio component test and a story with a failing API.
- [ ] AC18: given an unfinished job on the page → its status updates without reloading; given all jobs finished → refreshing stops; given a hidden tab → refreshing pauses — verified by a Studio hook test with fake timers and a story.
- [ ] AC19: given a job with no file name or no finish time → the cell shows a placeholder — verified by a Studio component test.
- [ ] AC20: `apps/api/openapi.json` and `packages/api-client/src/generated` carry the sort parameters; `make check`, `generate:check` and the Studio checks pass — verified by `make check`, `make openapi-check`, `npm run generate:check -w @form-lens/api-client` and the Studio checks.
- [ ] AC21: given jobs with and without a file name and `sort=filename` → jobs without one come last for both `order=asc` and `order=desc` — verified by an API repository contract test run against SQLite and the fake.
- [ ] AC22: given a polled refresh that changes a job's status → an assistive-technology announcement (`role="status"`) names the job and the new status once; a refresh with no change announces nothing — verified by a Studio component test and a story.

## Edge cases

- Page beyond the last (stale URL) → the last page or an empty-state with a way back to page 1, not an error.
- Unknown `sort`, `order`, `status` or form id in the URL → ignored with defaults, not a broken page.
- Sort by a column with empty values (file name, finished) → empty values come last in both directions (D1).
- A job changes status while the user is on a filtered page → it may drop out of that page at the next refresh.
- A finished job expires (`RESULT_TTL_HOURS`) between refreshes → it disappears from the list and the total.
- Very long file names → truncated in the cell, full name available on hover or focus.
- The form of a job was deleted → the job still shows its form name (it is kept with the job).

## Non-goals (out of scope)

- The Results screen, progress percentage, bulk actions, cancelling from the list.
- Multi-column sorting, free-text search, date-range filters, choosing the page size.
- Cursor pagination.

## Decisions

- D1: empty values sort last in both directions, written as explicit `NULLS LAST` so SQLite and the in-memory fake agree (decided by the user).
- D2: status sorts alphabetically by its value (decided by the user).
- D3: sort parameters are `sort` and `order`; default `created_at` / `desc` (decided by the user).
- D4: page size is 20 rows (decided by the user).
- D5: the row shows the status badge only, no stepper (the badge labels and variants exist at `apps/studio/features/extractions/utils/status-steps.ts:39-45`; decided by the code).
- D6: the list refreshes every 3 s while the page has an unfinished job and pauses while the tab is hidden (the single-job poller does the same at `apps/studio/features/extractions/utils/extraction-poller.ts:30,76`; decided by the code).
- D7: the list refreshes by re-rendering the page on the server (`router.refresh()`), with no new route (decided by the user).
- D9: the list announces real status changes to assistive technology, fixing in this change the leftover of the `new-document-upload-flow` review (decided by the user).
- D8: `id` is always the last sort key, so equal values keep a stable page order (`apps/api/src/formlens/extractions/adapters/sqlite_repository.py:140`; decided by the code).

## Open questions

<!-- The /sdd:clarify phase fills these in. The owner answers them BEFORE /sdd:plan. -->

- (none)

## Dependencies & prerequisites

<!-- What must be ready beforehand (other features, env vars, infra). -->

- `list-extractions-pagination-filters` (done): `GET /v1/extractions` with `limit`, `offset`, `status`, `template_id`. This feature extends it with sorting, which that spec listed as a non-goal.
- `new-document-upload-flow` (done): the `/jobs/[id]` page the rows open, and the Jobs navigation item.
- API change first (sorting), then `make openapi` and `npm run generate -w @form-lens/api-client`, then the Studio.

## Notes

<!-- Links: designs, API specs, ADRs -->

- Touches `api` (sorting), `@form-lens/api-client` (regenerated) and `@form-lens/studio` (table).
