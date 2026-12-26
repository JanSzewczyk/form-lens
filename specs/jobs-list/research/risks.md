<!-- risk-analyst · 2026-12-17 · 911c14e · brief: what adding sort to GET /v1/extractions and a jobs table in the Studio can break or forget -->
## risks · apps/api, apps/studio, packages/api-client
### Facts
- `GET /v1/extractions` has `status`, `template_id`, `limit` and `offset`, and no sort (`apps/api/src/formlens/extractions/entrypoints/router.py:101-138`). The docstring says "newest first".
- The sort lives in the repository: `order_by(created_at.desc(), id.desc())`, with the TTL filter `finished_at IS NULL OR finished_at > finished_after` (`apps/api/src/formlens/extractions/adapters/sqlite_repository.py:117-145`). The same filter feeds `total`.
- The signature `page(statuses, template_id, finished_after, limit, offset)` is repeated in four places: the port (`domain/ports.py:30`), the service (`service_layer/service.py:78-92`), the fake (`apps/api/tests/extractions/fakes.py:56-74`, which sorts `(created_at, id)` in memory) and the contract helper (`tests/extractions/test_repository_contract.py:391-401,433`).
- Only two indexes exist on `extractions`: `(status, created_at, id)` and `(finished_at)` (`adapters/tables.py:25-27`; `migrations/versions/v0001_initial.py:62-63`). Nothing indexes `filename` or `template_name`; `template_id` has no index either.
- Migration rule: 0001 may be edited in place until the first merge to `main` or deploy; after that every table change is a NEW revision. Versions v0001–v0003 exist. `tests/migrations/test_migrations.py` compares the migrated schema with the models (`apps/api/CLAUDE.md`).
- Column facts for the sort: `filename` is `String(255)` and nullable, and NULL for rows from before 0003 (`tables.py:45-46`). `template_name` is `String(100)`. `finished_at` is nullable. `status` is a string, so a lifecycle order would need a CASE.
- Case-folding and the SQLite default: `formlens_casefold` exists for template search only (`database.py:27,68-69`). Extraction queries have no collation, so the SQLite default applies.
- Existing list tests, all of which must keep passing (`apps/api/tests/extractions/test_api.py`):
  - newest-first, total and paging: 852, 872, 889
  - equal `created_at` across pages: 898
  - invalid params give 422: 996, 1103
  - ordering by `created_at`, not by insertion: 1116
  - TTL interplay: 1030, 1045, 1126, 1138, 1154, 1426
  - Repository contract: tie-break and paging, `test_repository_contract.py:406,418,503-515`. Service TTL: `test_service.py:193,208`.
- Contract chain: `apps/api/openapi.json` goes to `packages/api-client/src/generated/**`. The generated files that carry the params are `model/list-extractions-params.zod.ts:22-27`, `extractions/extractions.ts`, `.faker.ts` and `.msw.ts`. CI runs `generate:check type-check biome:ci knip:ci test:unit build` for the Studio and api-client (`.github/workflows/ci.yml:224`). The API contract job runs Spectral, oasdiff against `origin/main` and Schemathesis (`ci.yml:131-142`; `apps/api/Makefile:77-94`).
- `packages/api-client/src/client.test.ts:59-61` calls `listExtractions` with `status`, `template_id` and `limit`. `apps/api/oasdiff-ignore.txt` lists the earlier accepted breaking changes.
- Schemathesis has per-operation overrides only for POST routes (`apps/api/schemathesis.toml`), so a new enum query parameter is fuzzed with no override.
- The Studio `/jobs` page is currently `ComingSoon` (`apps/studio/app/(shell)/jobs/page.tsx:8-10`). `app/(shell)/placeholder-pages.test.tsx:4-16` asserts the placeholder text, the `<h1>` "Jobs" and `metadata.title`.
- Jobs nav and breadcrumb tests: `components/layout/nav-items.test.ts:6-32`, `app-breadcrumbs.test.tsx:17-29`, `shell-navigation.test.tsx:51,64`. E2E: `tests/e2e/forms.e2e.ts:82-88` (clicks the Jobs link, expects `/jobs$` and `aria-current`) and `new-document.e2e.ts:213`.
- The Studio has no list service for extractions. `features/extractions/server/services/extraction.service.ts` has only `getExtraction`, wrapped in `React.cache`, and returns the `[error, data]` tuple.
- Existing polling: `features/extractions/hooks/use-extraction-status.ts:19-50` and `utils/extraction-poller.ts` poll the single-job route `app/api/extractions/[id]/route.ts` every 3 s, with a visibility hook. The api-client is server-only (root `CLAUDE.md`), so a client-side list refresh needs a route or a server-side refresh.
- Studio conventions that apply (`apps/studio/CLAUDE.md`, `.claude/rules/studio-*.md`):
  - pages use `loadData`, and search params are parsed in `loadData`
  - the `function` keyword, `Array<T>`, and ternaries instead of `&&`
  - `@szum-tech/design-system` tokens, with no Table component in the DS list
  - Storybook a11y runs through addon-a11y; mocks come only from `@form-lens/api-client/mocks/*`
  - Faker uses a new seed per run, so assertions must override generated values
- Env: `RESULT_TTL_HOURS` (`config.py:226`) and `DEFAULT_PAGE_SIZE` (`pagination.py:41`) exist. The Studio env is in `apps/studio/data/env/server.ts`.

### Files
- `apps/api/src/formlens/extractions/{entrypoints/router.py,service_layer/service.py,domain/ports.py,adapters/sqlite_repository.py}` — sort params, port signature, ORDER BY.
- `apps/api/tests/extractions/{fakes.py,test_repository_contract.py,test_service.py,test_api.py,harness.py}` — the fake and the contract helper must follow the new signature.
- `apps/api/src/formlens/extractions/adapters/tables.py` and `migrations/versions/v0001_initial.py` (or a new `v0004_*`) — only if indexes are added.
- `apps/api/openapi.json`, `apps/api/oasdiff-ignore.txt` — regenerated; oasdiff may flag the new parameters.
- `packages/api-client/src/generated/**`, `packages/api-client/src/client.test.ts` — regenerated by `npm run generate`.
- `apps/studio/app/(shell)/jobs/page.tsx`, `placeholder-pages.test.tsx`, a new `features/extractions/...` list service, components, stories and a refresh route.
- `apps/studio/tests/e2e/forms.e2e.ts`, `components/layout/*.test.*` — Jobs-page expectations.
- `apps/api/docs/reference/problem-types.md`, `apps/api/README.md` — only if a new problem type or docs text is added.

### Risks
- Fake and SQLite can disagree on sort order. The fake sorts in Python (`fakes.py:73`): `None` cannot be compared with `str` there, and Python string order is by code point. SQLite sorts NULLs first on ASC and uses BINARY collation, so uppercase sorts before lowercase and Polish letters sort after Z. The contract tests run the same cases against both, so a divergence would show only if tests cover it. This bears on the open question about empty values.
- A stable tie-break: the `id` tie-break is now fixed to `desc` (`sqlite_repository.py:140`). Equal `filename`, `status` or NULL values are common, so each sort needs `id` as the last key. Pages overlap or skip rows otherwise (AC13). The existing test `test_api.py:898` covers only `created_at`.
- Sorting by `filename` or `template_name` with `LIMIT/OFFSET` scans and sorts the whole filtered set, because there is no index. Offset paging is already O(offset).
- TTL and `total` with sort by `finished_at`: the filter keeps unfinished rows (`finished_at IS NULL`). A user sort of `finished_at` mixes these NULL rows with finished ones. Rows can also expire between refreshes, so `total` and page boundaries shift (spec edge case, `specs/jobs-list/spec.md:69`).
- The default order must stay `created_at desc, id desc` when no params are given (AC15). The existing tests at `test_api.py:852,898,1116` guard it.
- Generated client: a missed `make openapi` or `generate` fails `generate:check` and `openapi-check`. The faker and MSW handlers regenerate, but tests that call `getListExtractionsResponseMock` may assume the old shape. Studio code that passes params must follow the new Zod types (`z.union(...null)` patterns).
- Schemathesis fuzzes the new enum params with no override. Check that invalid values return a documented 422, and that `responses` still lists 422 (`router.py:105`).
- Polling a list: no existing list route in the Studio, so there is nothing yet to reuse. The poller is per-job, with its own tests (`extraction-poller.test.ts`). The `no-store` and 10 s timeout fetch defaults apply to every refresh. A job that finishes can leave a filtered page, and an expired job disappears.
- The placeholder test and the e2e nav test will fail or need rewriting as soon as `/jobs` renders a table. The e2e needs a running API or MSW.
- A11y: sortable headers need `aria-sort` and buttons, and a polled status change needs a live region. The spec's open question about announcing polled changes is the leftover from `new-document-upload-flow`.
- URL state: unknown `sort`, `order`, `status`, form id or an out-of-range page must be parsed with defaults in `loadData`, not thrown. Raw `searchParams` are not read in components (page-layout rules).
- The API `limit` is at most 100 and `offset` at most 2^31-1 (`pagination.py:11-13`). A Studio page number from the URL must be clamped.
- Coverage: `fail_under` cannot be lowered (`apps/api/CLAUDE.md`), so every new sort branch needs tests.

### Open questions
- Where do NULLs sort in each direction? SQLite default is NULLs first on ASC, but the spec says "together at one end in both directions". The code settles neither.
- Is status sorted alphabetically or by lifecycle? Alphabetical needs no change; lifecycle needs a CASE and may need an index.
- Are new indexes wanted? No test or code asks for a performance bound. If yes, edit 0001 or add a new revision, depending on whether the first merge or deploy has happened (not decidable from the code; check `main`).
- Are the parameters `sort` and `order`, or one signed value? Nothing in the API fixes this (the `templates` list has only `search`).
- How does the client-side refresh reach the API: a new route under `app/api/`, or `router.refresh()`? No existing list route is present.
- The refresh interval, page size and env or config for them are not defined in code; `apps/studio/data/env/server.ts` and `config.py` hold none.
- No translations or i18n files were found; the Studio UI is English (memory note). No auth or permission layer was found on `/v1/extractions` or `/jobs`.
