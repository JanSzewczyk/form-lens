<!-- history-analyst · 2026-12-17 · 911c14e · brief: past changes behind GET /v1/extractions, /jobs/[id] polling, Orval regeneration; why the code is the way it is -->
## history · GET /v1/extractions list, /jobs/[id] polling, Forms list, Orval regen
### Facts
- The list endpoint was specified with "no sorting parameter" as an explicit non-goal. Order is fixed at `created_at` descending with an id tie-break (FR2), and there is no cursor pagination, no full-text search and no date-range filter. Source: `specs/list-extractions-pagination-filters/spec.md`, Non-goals, at `5645f09`. The spec was merged as PR #15, and the review (`specs/list-extractions-pagination-filters/review.md`, same commit) marks it READY with no sort-related finding.
- The list was built to mirror `list_templates` (`apps/api/src/formlens/templates/router.py`), with shared `limit`/`offset`, the `{items,total,limit,offset}` envelope, and `total` counting only the filtered rows. Source: `5645f09` spec Notes and FR1.
- Finished extractions past `RESULT_TTL_HOURS` are excluded from both the list and `total`, which is the negation of `Extraction.is_expired`. Source: `5645f09` commit message and spec FR7/AC13. The expiry rule lives in the domain model (`apps/api/src/formlens/extractions/domain/model.py`, blame: `2364865e` for the state machine, `80292421` for `CANCELLED`).
- The status filter was specified without `cancelled` (FR3 lists pending/running/completed/failed). The cancel work later added `?status=cancelled` (AC37) and counted it in `total`. Source: PR #37 body (NDUF-T1), commit `24f9a47`.
- The poller (`apps/studio/features/extractions/hooks/extraction-poller.ts`) was added in `f24ca83` (PR #40). It uses chained `setTimeout` at 3 s, stops on completed, failed, cancelled or 404, pauses while the tab is hidden, and runs one check at once when the tab becomes visible. Source: PR #40 body.
- The 3000 ms default was moved into `startExtractionPoller` and proved with fake timers in `282f084` (PR #46), replacing a wall-clock test. Source: PR #46 body, review blockers B5/B6 in `specs/new-document-upload-flow/review.md`.
- The Studio is `apps/studio/app/(shell)/jobs/[id]/page.tsx` (`f24ca83`). It renders on the server first, then hands off to the hook. An unknown or expired id shows the not-found page. The API route is `apps/studio/app/api/extractions/[id]/route.ts`, with `Cache-Control: no-store` and a non-UUID id refused before any API call (PR #40).
- Client generation moved to the Orval shared runtime with tuple returns in `41167a5` (PR #50). Every operation now returns `[ApiError, null] | [null, data]`, and `packages/api-client/orval.config.ts` changed in that commit. This was a BREAKING change.
- `listExtractions` was generated in `5645f09` (PR #15, task LEPF-86c5-T2): `packages/api-client/src/generated/extractions/extractions.ts`, `generated/model/extractionPage.ts`, `generated/model/listExtractionsParams.ts`, and a test in `packages/api-client/src/index.test.ts:42` that checks repeated `status` on the wire.
- The cancel work (PR #37, `24f9a47`) added `filename`, `template_name` and `fields` from the submit-time snapshot. The client was regenerated in `f063e45` (PR #39), and the snapshot was documented in `0d629b4`.

### Files
- `apps/api/src/formlens/extractions/entrypoints/router.py` — changed with `schemas.py`, `service.py`, `sqlite_repository.py` and `ports.py` in `5645f09` (list route at lines 93-111)
- `apps/api/src/formlens/extractions/adapters/sqlite_repository.py` — `page` method at line 115, changed in `5645f09`
- `apps/api/openapi.json` — +166 lines in `5645f09`, regenerated in `24f9a47` and `4d4d59f`
- `apps/api/tests/test_health.py` — pins every operation of `openapi.json`; each new operation needs a line here (`24f9a47` note, `5645f09` +1 line)
- `apps/api/oasdiff-ignore.txt` — accepts the added `cancelled` enum value (`24f9a47`)
- `packages/api-client/src/generated/**` — generated, changed together with `openapi.json` in `5645f09`, `f063e45`, `befc6a1`
- `apps/api/README.md` and `apps/api/docs/reference/problem-types.md` — doc edits in `5645f09`, `24f9a47`, `0d629b4`
- `specs/capabilities.yml` — SDD config moved to format 3 in `5645f09` (PR #15)

### Patterns to follow
- Each contract change went as: API code and tests, then `make openapi`, then `npm run generate -w @form-lens/api-client`, then a separate `chore(api-client)` or `feat(api-client)` regeneration commit (`5645f09`, `f063e45`, `befc6a1`).
- Spec, then plan, then tasks, then code. Each task is tagged with its task ID in the commit body (`LEPF-86c5-T1`, `NDUF-T1`).
- Each API test file came with HTTP-level tests (`tests/extractions/test_api.py`) plus repository contract tests (`test_repository_contract.py`) (`5645f09`, `24f9a47`).
- A status-page change in the Studio came with stories and unit tests for the hook, using fake timers (PR #40, PR #46).

### Risks
- A new `status` or `sort` value changes the OpenAPI enum and trips oasdiff. The cancel change needed an ignore entry (`24f9a47`, PR #37).
- `tests/test_health.py` fails when a route is added and not pinned there (`24f9a47`, PR #37).
- The tuple-return change was breaking for every Studio call site (`41167a5`, PR #50). Any regeneration that touches `runtime.ts` has the same blast radius.
- The poll stop-conditions are coupled to the status enum. Adding a status (`cancelled`, PR #37) required changes in the poller and its stories (PR #40, `f24ca83`).

### Open questions
- The history gives no reason for "no sort parameter" beyond the spec's non-goal list. The spec has no discussion of the decision, and PR #15 has no review comments. The decision is not explained.
- Nothing in the history explains why the template is a snapshot taken at submit time. PR #37 and `0d629b4` only say "form snapshot" and "template copy". The reasoning is not recorded.
- The list has no index, by design (spec Non-goals). No history shows what a sort on `created_at` or another column would cost.
- `specs/jobs-list/` is untracked in the worktree and `specs/capabilities.yml` is modified. Neither has commits, so their history is unknown.
- `gh pr list` for the commits `befc6a1`, `5645f09` and `f063e45` did not return PRs beyond #15, #39 and #40. The regeneration history is therefore taken from commit messages only.
