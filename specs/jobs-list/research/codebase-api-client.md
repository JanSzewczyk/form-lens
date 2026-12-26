<!-- codebase-surveyor · 2026-12-17 · 911c14e · brief: how list_extractions is generated and exposed in packages/api-client, how query params are typed and serialized, what must be regenerated when sort and order are added -->
## codebase · @form-lens/api-client (library · packages/api-client)
### Facts
- Orval config: input `../../apps/api/openapi.json`, client `fetch`, `mode: "tags-split"`, `namingConvention: kebab-case`, zod schemas to `src/generated/model`, msw + faker mocks, output `src/generated`, `clean: true`, `urlEncodeParameters: true` (`packages/api-client/orval.config.ts:25-56`).
- `listExtractions(params?: ListExtractionsParams, options?)` in `src/generated/extractions/extractions.ts:59-65`; URL builder `getListExtractionsUrl` at `:43-49` calls `serializeQuery(params, { explode: ["status"] })`, so `status` is repeated (`?status=a&status=b`), and no other param is in `explode`, so new scalar params go through the default branch (`runtime.ts:137-205`).
- Array values not in any meta key are joined with commas (`runtime.ts:130` `value.join(',')`, default path after `:179`). Only `status` is exploded (`extractions.ts:46`).
- `ListExtractionsParams` zod object (`packages/api-client/src/generated/model/list-extractions-params.zod.ts:22-27`): `status` = nullable array of enum ExtractionStatus, optional; `template_id` = nullable uuid, optional; `limit` = nullable int 1..100, optional (default not in zod, server default 20); `offset` = int 0..2147483647, `.default(0)`. Type is `zod.input` (`:29-30`). Constants `listExtractionsParamsLimitOneMax`, `...OffsetDefault/Min/Max` at `:15-19`.
- Parameter types come from the spec: `apps/api/openapi.json:1136-1227` (`/v1/extractions` get, operationId `list_extractions`, four query params, all `required: false`; `offset` is a plain integer, `limit` and `status`/`template_id` are `anyOf` with null).
- Response: `ExtractionPage` (`src/generated/model/extraction-page.zod.ts:23-53`) with `items`, `limit`, `offset`, `total`. No sort or order fields in it.
- Operation wrapper: `execute({...schema: ExtractionPage}, customFetchFetcher)` returns the `[ApiError, null] | [null, data]` tuple (`extractions.ts:59-65`; config in `orval.config.ts:38-52`, mutator `./src/fetcher.ts`).
- Mocks: `src/generated/extractions/extractions.msw.ts:45-55` (`getListExtractionsMockHandler`, `http.get('*/v1/extractions')`, ignores query params); `extractions.faker.ts:33` (`getListExtractionsResponseMock`). Re-exported from `src/generated/model/index.faker.ts` (not read in full).
- Package exports: `./client/*` → `src/generated/*/*.ts`, `./schemas/*` → `src/generated/model/*.zod.ts`, `./mocks/*` → `src/generated/*/*.msw.ts` (`packages/api-client/package.json:7-13`).
- Scripts: `generate` = `orval`; `generate:check` = `node scripts/generate-check.mjs` (`package.json:15-16`). The check runs `npx orval` with `ORVAL_OUT=src/.generated-check`, diffs file by file against `src/generated`, and fails on any difference (`scripts/generate-check.mjs:17-36`).
- Nx: `generate` inputs include `apps/api/openapi.json`; outputs `src/generated` (`package.json:48-70`).
- No `packages/api-client/CLAUDE.md` exists (Glob returned none).
- `openapi.json` contains no `sort` or `order` parameter today (grep on `"sort"|"order"` matched nothing in the file).

### Files
- `packages/api-client/src/generated/extractions/extractions.ts` — generated operation, URL builder, JSDoc (from the spec description). Changes on regen. Reuse for Studio.
- `packages/api-client/src/generated/model/list-extractions-params.zod.ts` — generated query schema. Changes on regen (new `sort`/`order` keys and their enums, if the spec declares enums).
- `packages/api-client/src/generated/model/extraction-page.zod.ts` — response schema, unchanged by a query-only change.
- `packages/api-client/src/generated/runtime.ts` — `serializeQuery`, `QueryMeta`. Not generated per operation; holds the serialization rules.
- `packages/api-client/orval.config.ts` — generator settings; the `explode` for `status` comes from the spec's array param.
- `packages/api-client/scripts/generate-check.mjs` — the drift gate.
- `packages/api-client/src/generated/extractions/extractions.msw.ts` and `.faker.ts` — mocks for the operation; no query-param logic.

### Patterns to follow
- Generated files are in `src/generated/<tag>/<tag>.ts` and `src/generated/model/<name>.zod.ts` (kebab-case of the schema name), with `index.faker.ts` as the model barrel for mocks (`orval.config.ts:53`, `package.json:9-12`).
- Query params are zod objects with the `Params` suffix (`list-extractions-params.zod.ts:22`), and the type is `zod.input` (`:29`).
- Existing enum param pattern: `status` uses `zod.enum([...])` inline inside the array (`list-extractions-params.zod.ts:23`), with `ExtractionStatus` referenced from the spec (`openapi.json:1150`).

### Risks
- Any new query param changes `getListExtractionsUrl` and the `listExtractions` signature, so every caller passing `ListExtractionsParams` sees the new keys (`extractions.ts:43,59`). Callers in the Studio not read here.
- `serializeQuery` joins arrays with commas unless the key is in `explode`/`repeat`; a multi-value sort field would not be repeated by default (`runtime.ts:130,164`). Check against the spec's `style`/`explode` for the array form.
- The msw handler matches `*/v1/extractions` and ignores the query string, so a query-driven mock needs a custom resolver (`extractions.msw.ts:46`).
- `generate:check` reruns orval and fails on any diff, so a spec change without `npm run generate` breaks CI (`scripts/generate-check.mjs:33-35`).

### Open questions
- Whether the regenerated `sort`/`order` enums land inline in `list-extractions-params.zod.ts` or as new `model/*.zod.ts` files; depends on how the spec declares them (not settled here).
- Regeneration order: this read did not confirm the `make openapi` step in `apps/api` (the apps/api CLAUDE.md lists it as the way to regenerate `openapi.json`), so the spec is regenerated first and then `npm run generate -w @form-lens/api-client`, then `npm run generate:check -w @form-lens/api-client` to confirm no drift.
- The Python side that produces `sort` (Pydantic/FastAPI query model) was out of scope; not read.
