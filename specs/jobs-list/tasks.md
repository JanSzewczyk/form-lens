# Tasks: Jobs List In Studio

**Spec:** `specs/jobs-list/spec.md`  **Plan:** `specs/jobs-list/plan.md`
**Epic:** JL

## Epic: Jobs List In Studio

### T1: Sort and order on GET /v1/extractions
project: api
status: done
depends_on: []
acceptance: AC5, AC6, AC9, AC11, AC12, AC13, AC14, AC15, AC21
plan: High-level approach, Contracts, File-by-file change list › api, Risks & mitigations
scope:
- `ExtractionSort` and `SortOrder` `StrEnum`s; `sort` / `order` Query params with descriptions and examples, defaults `created_at` / `desc`; invalid value → existing 422 problem type.
- Port, service and repository `page()` take `sort` and `order`; ORDER BY from the field and direction, explicit `NULLS LAST` in both directions, `id` always the last key.
- The in-memory fake sorts the same way (empty values last, `id` tie-break, no `None` vs `str` comparison).
- Tests: repository contract per column and direction against SQLite and the fake, empty file name last, equal values across two pages, sort with `status` and `template_id`; service forwards the sort; API 200 per field, default order unchanged, parametrized 422 for `sort=unknown` and `order=sideways`.
- `make openapi` regenerates `openapi.json`; README list-endpoint line mentions sorting; `make check` and `make openapi-check` pass (Schemathesis, Spectral, oasdiff included).
files: apps/api/src/formlens/extractions/domain/ports.py, apps/api/src/formlens/extractions/domain/model.py, apps/api/src/formlens/extractions/entrypoints/router.py, apps/api/src/formlens/extractions/service_layer/service.py, apps/api/src/formlens/extractions/adapters/sqlite_repository.py, apps/api/tests/extractions/fakes.py, apps/api/tests/extractions/test_repository_contract.py, apps/api/tests/extractions/test_service.py, apps/api/tests/extractions/test_api.py, apps/api/openapi.json, apps/api/README.md, packages/api-client/src/generated/**
provides:
- `GET /v1/extractions?sort=filename|template_name|status|created_at|finished_at&order=asc|desc → 200 | 422` — api-client regeneration
notes: No index or migration (plan). Existing ordering and TTL tests (`test_api.py` 852, 898, 1116) must pass unchanged. `fail_under` cannot be lowered, so every new sort branch needs a test. Add to `oasdiff-ignore.txt` only if oasdiff flags the new parameters.

### T2: Regenerate the api-client with sort parameters
project: @form-lens/api-client
status: done
depends_on: T1
acceptance: AC20
plan: Contracts, File-by-file change list › @form-lens/api-client
scope:
- The client was regenerated in T1's PR (`b9bc60d`); confirm `generate:check` is clean.
- `client.test.ts`: `listExtractions` sends `sort` and `order` on the wire (reuse the `status` wire test).
- `generate:check`, type-check, biome, knip and unit tests pass.
files: packages/api-client/src/generated/**, packages/api-client/src/client.test.ts
uses:
- `GET /v1/extractions?sort=filename|template_name|status|created_at|finished_at&order=asc|desc → 200 | 422` — the source of the regenerated types
provides:
- `listExtractions(params: ListExtractionsParams): Promise<[ApiError, null] | [null, ListExtractionsResponse]>` — from `@form-lens/api-client/client/extractions`, server code only
- `ListExtractionsParams` and its Zod schema in `@form-lens/api-client/schemas/list-extractions-params` — Studio params and service
notes: Never edit `src/generated`. Tests calling `getListExtractionsResponseMock` may assume the old shape; check them in the Studio task.

### T3: Studio data layer for the jobs list
project: @form-lens/studio
status: done
depends_on: T2
acceptance: AC3, AC5, AC6, AC7, AC10
plan: High-level approach, File-by-file change list › @form-lens/studio
scope:
- `listExtractions` service: tuple result, offset from page, page size 20, a 3 s list timeout like `listTemplates` (`timeoutMs`), passes `status`, `template_id`, `sort`, `order`; error mapping; reuses `template.service.ts` patterns.
- `job-list-params.ts`: parse `page`, repeated `status`, `form`, `sort`, `order` with defaults; unknown or out-of-range values fall back and never throw; page clamped to the API offset limit.
- `jobListHref(params, patch)` builds links that keep the rest and reset the page to 1 on a filter or sort change.
- `listFormOptions()` in the templates service for the form filter (limit 100; larger lists accepted incomplete, see plan open question).
- Export `BADGE` from `status-steps.ts` for the table.
- Unit tests for service, params (invalid and repeated values, page reset, clamping) and the options function.
files: apps/studio/features/extractions/server/services/extraction.service.ts, apps/studio/features/extractions/server/services/extraction.service.test.ts, apps/studio/features/extractions/utils/job-list-params.ts, apps/studio/features/extractions/utils/job-list-params.test.ts, apps/studio/features/extractions/utils/status-steps.ts, apps/studio/features/extractions/utils/status-steps.test.ts, apps/studio/features/templates/server/services/template.service.ts, apps/studio/features/templates/server/services/template.service.test.ts
uses:
- `listExtractions(params: ListExtractionsParams): Promise<[ApiError, null] | [null, ListExtractionsResponse]>` — the API call
provides:
- `listExtractions(args: { page: number; status: Array<ExtractionStatus>; templateId: string | null; sort: JobSort; order: JobOrder }): Promise<[ApiError, null] | [null, { items: Array<Extraction>; total: number }]>`
- `parseJobListParams(searchParams: Record<string, string | Array<string> | undefined>): JobListParams`
- `jobListHref(params: JobListParams, patch: Partial<JobListParams>): string`
- `listFormOptions(): Promise<[ApiError, null] | [null, Array<{ id: string; name: string }>]>`
notes: Follow the Forms list (`template-list-params.ts`, `loadData`). The `function` keyword, `Array<T>`, ternaries instead of `&&`. Faker uses a new seed per run; override generated values in assertions.

### T4: Jobs table, filters, pager and list states
project: @form-lens/studio
status: done
depends_on: T3
acceptance: AC1, AC2, AC3, AC4, AC7, AC8, AC10, AC16, AC17, AC19
plan: High-level approach, File-by-file change list › @form-lens/studio
scope:
- `job-table.tsx`: long file names truncated with the full name in a `title`; semantic `<table>`; columns file name, form name, status badge, submitted, finished; row link to `/jobs/[id]`; sortable headers with `aria-sort` and a link inside the `th` (first click ascending, second descending, URL carries the sort); placeholder in empty file-name and finished cells.
- `job-filters.tsx`: status checkboxes in a GET form, form select, "clear filters" link; a change resets the page.
- `job-pager.tsx`: previous / next links with position and total; previous disabled on the first page, next on the last (reuse `template-pager.tsx`).
- `job-list.tsx`: states unavailable (error with retry, filters and sort kept), empty, no match with clear link, page past the end with a way back, table.
- Component tests and stories: empty, no match, error, sorted; mocks from `@form-lens/api-client/mocks/*`.
- Design system has no Table component (verify); plain table with tokens. Storybook a11y passes.
files: apps/studio/features/extractions/components/job-table.tsx, apps/studio/features/extractions/components/job-table.test.tsx, apps/studio/features/extractions/components/job-table.stories.tsx, apps/studio/features/extractions/components/job-filters.tsx, apps/studio/features/extractions/components/job-filters.test.tsx, apps/studio/features/extractions/components/job-filters.stories.tsx, apps/studio/features/extractions/components/job-pager.tsx, apps/studio/features/extractions/components/job-pager.test.tsx, apps/studio/features/extractions/components/job-pager.stories.tsx, apps/studio/features/extractions/components/job-list.tsx, apps/studio/features/extractions/components/job-list.test.tsx, apps/studio/features/extractions/components/job-list.stories.tsx, apps/studio/features/extractions/components/job-*.test.tsx
uses:
- `parseJobListParams(searchParams: Record<string, string | Array<string> | undefined>): JobListParams`
- `jobListHref(params: JobListParams, patch: Partial<JobListParams>): string`
- `listExtractions(args: { page: number; status: Array<ExtractionStatus>; templateId: string | null; sort: JobSort; order: JobOrder }): Promise<[ApiError, null] | [null, { items: Array<Extraction>; total: number }]>` — result types only
provides:
- `JobList(props: { result: [ApiError, null] | [null, { items: Array<Extraction>; total: number }]; params: JobListParams; forms: Array<{ id: string; name: string }> }): JSX.Element` — the page
notes: Components never read raw `searchParams`; they get parsed params. Retry is a link to the same URL.

### T5: Live status refresh and announcements
project: @form-lens/studio
status: done
depends_on: T4
acceptance: AC18, AC22
plan: High-level approach, File-by-file change list › @form-lens/studio, Risks & mitigations
scope:
- `use-job-list-refresh.ts`: `router.refresh()` every 3 s while any shown job is unfinished; stops when all are final; pauses while the tab is hidden and resumes on visible (reuse the visibility rules of `extraction-poller.ts`).
- `job-list-refresher.tsx`: mounts the hook and keeps a `role="status"` region; announces a job's name and new status once when a status differs from the previous render; announces nothing when unchanged.
- The studio unit project runs in node with no `renderHook`: put the interval, stop-when-final, pause-when-hidden and status-change rules in a pure util (`utils/job-list-refresh.ts`, injected visibility source, like `extraction-poller.ts`) tested with fake timers; the hook and component stay thin and are covered by Storybook play tests (polling, announcement once, none when unchanged).
files: apps/studio/features/extractions/hooks/use-job-list-refresh.ts, apps/studio/features/extractions/utils/job-list-refresh.ts, apps/studio/features/extractions/utils/job-list-refresh.test.ts, apps/studio/features/extractions/components/job-list-refresher.tsx, apps/studio/features/extractions/components/job-list-refresher.stories.tsx, apps/studio/app/(shell)/jobs/(list)/page.tsx, apps/studio/app/(shell)/jobs/(list)/page.test.tsx, apps/studio/features/extractions/utils/extraction-poller.ts, apps/studio/features/extractions/utils/extraction-poller.test.ts
provides:
- `JobListRefresher(props: { jobs: Array<{ id: string; filename: string | null; status: ExtractionStatus }> }): JSX.Element` — the page
notes: `FINAL_STATUSES` comes from `features/extractions/schemas/extraction.ts`. A job leaving a filtered page or expiring while refreshing is accepted (spec edge cases).

### T6: Jobs page, loading state and placeholder cleanup
project: @form-lens/studio
status: done
depends_on: T3, T4, T5
acceptance: AC1, AC3, AC16, AC17, AC20
plan: File-by-file change list › @form-lens/studio
scope:
- `app/(shell)/jobs/page.tsx`: `force-dynamic`, `loadData` parses params, loads jobs and form options, header, `JobList`, `JobListRefresher`; `loading.tsx` skeleton.
- Page test (mocked list, URL params, reload shows the same page) and loading test (reuse the Forms list ones).
- Delete `placeholder-pages.test.tsx` (both tests are about Jobs) and remove the Jobs story from `coming-soon.stories.tsx`; decide whether `coming-soon.tsx` stays (check `knip:ci`); e2e Jobs link lands on the table (still `/jobs$`).
- Studio checks pass: `generate:check type-check biome:ci knip:ci test:unit build`.
files: apps/studio/app/(shell)/jobs/page.tsx, apps/studio/app/(shell)/jobs/page.test.tsx, apps/studio/app/(shell)/jobs/loading.tsx, apps/studio/app/(shell)/jobs/loading.test.tsx, apps/studio/app/(shell)/placeholder-pages.test.tsx, apps/studio/components/layout/coming-soon.stories.tsx, apps/studio/tests/e2e/forms.e2e.ts, apps/studio/app/(shell)/jobs/(list)/**, apps/studio/components/layout/coming-soon.tsx, apps/studio/features/extractions/components/job-list-focus.tsx, apps/studio/features/extractions/components/job-list-focus.stories.tsx, apps/studio/features/extractions/components/job-filters.tsx, apps/studio/features/extractions/components/job-list.tsx, apps/studio/features/extractions/components/job-list.stories.tsx, apps/studio/features/extractions/components/job-list-refresher.tsx, apps/studio/features/extractions/components/job-list-refresher.stories.tsx, apps/studio/features/extractions/hooks/use-job-list-refresh.ts, apps/studio/features/extractions/utils/job-list-params.ts, apps/studio/features/extractions/utils/job-list-params.test.ts, apps/studio/features/templates/server/services/template.service.ts, apps/studio/features/templates/server/services/template.service.test.ts
uses:
- `parseJobListParams(searchParams: Record<string, string | Array<string> | undefined>): JobListParams`
- `listExtractions(args: { page: number; status: Array<ExtractionStatus>; templateId: string | null; sort: JobSort; order: JobOrder }): Promise<[ApiError, null] | [null, { items: Array<Extraction>; total: number }]>`
- `JobList(props: { result: [ApiError, null] | [null, { items: Array<Extraction>; total: number }]; params: JobListParams; forms: Array<{ id: string; name: string }> }): JSX.Element`
- `JobListRefresher(props: { jobs: Array<{ id: string; filename: string | null; status: ExtractionStatus }> }): JSX.Element`
- `listFormOptions(): Promise<[ApiError, null] | [null, Array<{ id: string; name: string }>]>`
notes: From JL-T5: mount `JobListRefresher` outside `JobList`'s conditional branches (list, empty, filtered-empty) so the last announcement is kept; pass only `{ id, filename, status }`; decide what a failed load does (passing `[]` or `error.tsx` stops refreshing and drops previous statuses); check on the real page that a pending refresh does not noticeably delay pager, filter and row-link clicks. A well-formed but unknown `form` id must be ignored (spec edge case): check it against `listFormOptions` before calling `listExtractions`; if the options fail to load, pass it through. Nav, breadcrumb and shell-navigation tests for Jobs should keep passing unchanged (verify). The e2e needs a running API or MSW.

## Flow

```mermaid
flowchart LR
  T1["T1 Sort and order on GET"] --> T2["T2 Regenerate the api-client with sort"]
  T2 --> T3["T3 Studio data layer for the"]
  T3 --> T4["T4 Jobs table, filters, pager and"]
  T4 --> T5["T5 Live status refresh and announcements"]
  T3 --> T6["T6 Jobs page, loading state and"]
  T4 --> T6
  T5 --> T6
```

Order: T1 → T2 → T3 → T4 → T5 → T6
