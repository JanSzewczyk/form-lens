<!-- codebase-surveyor · 2026-12-17 · 911c14e · brief: where GET /v1/extractions lives, how ordering/pagination/filtering is done, what adding sort + direction touches -->
## codebase · api (backend · apps/api)
### Facts
- Route `GET /v1/extractions`, `operation_id="list_extractions"`, params `status` (list of ExtractionStatus, repeated = OR), `template_id` (UUID), plus `limit`/`offset` via `get_page_params`; returns `ExtractionPage`; docstring says "newest first" (`src/formlens/extractions/entrypoints/router.py:101-138`).
- Service `ExtractionService.page(statuses, template_id, limit, offset)` builds `finished_after = clock() - result_ttl` and calls the repository (`src/formlens/extractions/service_layer/service.py:78-92`).
- Port `ExtractionRepository.page` (keyword-only: statuses, template_id, finished_after, limit, offset) returns `(items, total)`; the docstring fixes "newest first, id breaks a tie" (`src/formlens/extractions/domain/ports.py:30-46`).
- SQLite implementation: filters are built as a list of `where` clauses; ordering is hard-coded `ORDER BY created_at DESC, id DESC`, then `.limit().offset()`; `total` is a separate `count(*)` over the same clauses in the same session (`src/formlens/extractions/adapters/sqlite_repository.py:117-145`, order at line 140).
- Only one index covers ordering: `ix_extractions_status_created_at_id` (status, created_at, id); `ix_extractions_finished_at` exists for expiry (`src/formlens/extractions/adapters/tables.py:21-28`). No index on filename, template_name or a sort of finished_at.
- Columns available for sorting: `template_name` (String(100)), `filename` (String(255), nullable), `status` (String(10)), `created_at`, `finished_at` (nullable) (`tables.py:33-46`).
- Fake repository mirrors the sort in Python: `matching.sort(key=(created_at, id), reverse=True)` then slice (`tests/extractions/fakes.py:56-74`).
- Pagination: `Page[T]` envelope (items, total, limit, offset); `limit` 1-100, default `settings.default_page_size`; `offset` 0..2^31-1 (`src/formlens/pagination.py:11-53`).
- Repeated scalar query params are refused as 422 `repeated_parameter`, decided from the OpenAPI schema (non-array params) (`src/formlens/query.py:16-52`).
- `ExtractionStatus` is a `StrEnum` (`src/formlens/extractions/domain/model.py:17`); response fields `template_name` and `filename` are in `ExtractionResponse` (`src/formlens/extractions/entrypoints/schemas.py:31-56`).
- Latest migration is `v0003_extraction_cancel_filename.py`; a sort on existing columns needs no table change (`src/formlens/migrations/versions/`).

### Files
- `src/formlens/extractions/entrypoints/router.py` — route, query params, docstring; add the sort params here. reuse
- `src/formlens/extractions/service_layer/service.py` — `page()` passes filters through; add sort args. reuse
- `src/formlens/extractions/domain/ports.py` — `page()` port signature and docstring. reuse
- `src/formlens/extractions/adapters/sqlite_repository.py` — `page()` ORDER BY is the only ordering code. reuse
- `src/formlens/extractions/adapters/tables.py` — ExtractionRow columns and indexes.
- `tests/extractions/fakes.py` — in-memory `page()` used by service/API tests; must mirror the sort.
- `src/formlens/pagination.py` and `src/formlens/query.py` — shared page params and repeated-param guard. reuse
- `tests/extractions/test_repository_contract.py:391-453` — `page_ids` helper and existing ordering/tie tests.
- `tests/extractions/test_api.py:986-1013` — parametrized 422 tests for bad filter/page params (pattern for invalid sort).
- `apps/api/openapi.json` — generated; committed with the API change.

### Patterns to follow
- Query params are snake_case (`template_id`, `limit`, `offset`); enums as StrEnum with Query description and examples (`router.py:110-124`).
- Test names are full sentences: `test_a_repeated_status_matches_any_of_them`, `test_an_invalid_filter_or_page_parameter_is_a_422_problem` (`test_api.py:946, 996`).
- Repository contract tests use `stored(...)` and `page_ids(...)` helpers (`test_repository_contract.py:372-403`).
- Route docstring: summary and consumer prose only, no Args/Returns (api CLAUDE.md:88).
- Regenerate: `make openapi` (`uv run python scripts/export_openapi.py`), check with `make openapi-check` (`apps/api/Makefile:65-69`); then the Studio client `npm run generate -w @form-lens/api-client` (root CLAUDE.md).
- Every 422 case is documented via `responses={422: problem_response(VALIDATION_ERROR)}` already (`router.py:105`); test asserts the response list (`test_api.py:515`).

### Risks
- The ORDER BY tie-break is already `id DESC` (`sqlite_repository.py:140`); a sort on a nullable column (`finished_at`, `filename`) has NULL ordering that SQLite decides (NULLs sort first in ASC), not stated in the code.
- The fake repo and the SQLite repo sort separately; a sort change in one can pass tests in the other unless the contract test runs both (`fakes.py:73`, `test_repository_contract.py:391`).
- `ix_extractions_status_created_at_id` serves only the created_at order with a status filter; other sorts scan and sort the filtered set (`tables.py:25`).
- Route docstring and port docstring both state "newest first" as fixed behaviour (`router.py:126`, `ports.py:39-44`); they change with the default.
- `api CLAUDE.md` says the problem-types doc needs a row for each new domain error (`docs/reference/problem-types.md`); a 422 for a bad sort value uses the existing validation-error type, so no new row is needed if it is an enum Query.

### Open questions
- No existing sort parameter or sort-field enum in the codebase; naming (`sort`/`direction` vs `sort_by`/`order`) is not settled by code.
- Whether the Studio table's `submitted`/`finished` labels map to `created_at`/`finished_at` is not in the API code (only the brief).
- Behaviour of `finished_at` ordering for pending/running rows (NULL) is not specified in the code.
- Whether `filename` NULL rows (pre-0003) sort first or last is not specified.
