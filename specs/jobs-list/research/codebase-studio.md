<!-- codebase-surveyor · 2026-12-17 · 911c14e · brief: what exists in the Studio for a Jobs list (placeholder, /jobs/[id], Forms list pattern, polling, status badge, breadcrumb, test conventions) -->
## codebase · @form-lens/studio (web · apps/studio)
### Facts
- /jobs is a static ComingSoon placeholder with metadata title "Jobs" (`apps/studio/app/(shell)/jobs/page.tsx:4-10`).
- Forms list is the closest pattern: `force-dynamic`, `loadData` parses params, calls the service, maps the tuple to a status (`apps/studio/app/(shell)/forms/(list)/page.tsx:17-41`), renders the header and `TemplateList` (`:43-60`).
- Params parsing: `q` trimmed and capped at 100, `page` clamped to >=1; `firstValue` already takes the first of a repeatable param (`apps/studio/features/templates/utils/template-list-params.ts:3-24`). No status/form/sort parsing exists.
- Empty and error states live in `TemplateList`: unavailable Alert (`features/templates/components/template-list.tsx:31-38`), no-items Empty (`:42-61`), no-match Empty with "Clear search" (`:71-87`), page past the end (`:88-100`). Count line is `role="status"` (`:67-69`).
- Forms are a card grid, not a table (`template-list.tsx:102-123`). No Studio `<Table>` usage found in the repo; whether the design system exports one is not verified.
- Pager builds `?q&page` and omits page 1 (`features/templates/components/template-pager.tsx:11-21`); hidden when one page (`:26-28`); Previous/Next with `rel`, "Page X of Y" (`:31-48`).
- Search is a plain GET form, `role="search"`, `name="q"`, resets to page 1 by omission (`features/templates/components/template-search.tsx:9-25`).
- Service pattern: `listTemplates({page, search})` returns `ApiResult`, offset computed, 3 s timeout, `TEMPLATE_PAGE_SIZE = 12` (`features/templates/server/services/template.service.ts:14-57`). No logging in the service (per apps/studio/CLAUDE.md "Feature Module Structure").
- No extraction list service exists; `features/extractions/server/services/extraction.service.ts` has only `getExtraction` (React.cache) and `isExtractionId` (`:9-32`).
- Extraction view schema and final statuses: `features/extractions/schemas/extraction.ts:6-29`.
- Status badge: no standalone component. Badge label and variant per status come from `BADGE` (`features/extractions/utils/status-steps.ts:39-45`); rendered inline in `features/extractions/components/extraction-status-view.tsx:108`.
- Polling: `startExtractionPoller` checks one extraction every 3 s (`features/extractions/utils/extraction-poller.ts:30,53-60`), URL `/api/extractions/<id>` (`features/extractions/hooks/use-extraction-status.ts:19-50`, url at `:43`). It stops at final status or 404 (`extraction-poller.ts:102-108`), sends nothing while hidden (`:76`, `:112-118`), and does not start for a final initial status (`:61-63`). It is single-job only; no list-level poll exists.
- Visibility pattern elsewhere: `components/layout/api-status-live.tsx:96-100` listens to `visibilitychange`; the story helper overrides `visibilityState` (`components/layout/api-status-live.stories.tsx:43-48`).
- Jobs detail page: `loadData` calls notFound on 404/422 and throws otherwise (`app/(shell)/jobs/[id]/page.tsx:15-29`), unlike the forms list which renders an unavailable state. `generateMetadata` titles "Job <template_name>" (`:32-37`).
- Breadcrumb: `/jobs` already yields a single "Jobs" current crumb (`components/layout/app-breadcrumbs.tsx:22-28`); `/jobs/<id>` adds the raw id as label (`:34-37`). Sidebar entry "Jobs" → `/jobs` (`components/layout/nav-items.ts:12`).
- API contract (outside apps/studio, read for facts): `GET /v1/extractions` takes repeatable `status` and `template_id`, returns newest-first with `total` across pages (`apps/api/src/formlens/extractions/entrypoints/router.py:101-138`). No sort parameter (`:107-124`).

### Files
- `apps/studio/app/(shell)/jobs/page.tsx` — placeholder to replace.
- `apps/studio/app/(shell)/forms/(list)/page.tsx` — reuse as the page template (loadData, tuple, force-dynamic).
- `apps/studio/features/templates/components/template-list.tsx` — reuse as the list-state template; not a table.
- `apps/studio/features/templates/components/template-pager.tsx`, `template-search.tsx` — reuse for prev/next and GET-form filter.
- `apps/studio/features/templates/utils/template-list-params.ts` — reuse for `page`/`q` parsing; extend for status and form.
- `apps/studio/features/templates/server/services/template.service.ts` — the tuple service to copy for a list service.
- `apps/studio/features/extractions/utils/status-steps.ts` — reuse `BADGE` labels and variants.
- `apps/studio/features/extractions/utils/extraction-poller.ts` — reuse the visibility/stop rules; the list needs a different target.
- `apps/studio/features/extractions/schemas/extraction.ts` — `FINAL_STATUSES` for "unfinished" detection.
- `apps/studio/components/layout/app-breadcrumbs.tsx` — "Jobs" crumb already exists for `/jobs`.

### Patterns to follow
- Tests: colocated `page.test.tsx` and `loading.test.tsx` beside pages; component tests use `renderToStaticMarkup` with AC-numbered titles (`features/templates/components/template-list.test.tsx:25-135`).
- Stories: `*.stories.tsx` with `meta.story` and `.test(...)` play functions (`components/layout/app-sidebar.stories.tsx:48-60`).
- Loading skeleton per list route: `app/(shell)/forms/(list)/loading.tsx` plus `loading.test.tsx`.
- Services: `features/<domain>/server/services/<entity>.service.ts`, `import "server-only"`, `React.cache` for single reads (`features/extractions/server/services/extraction.service.ts:1,20`).

### Risks
- `app/(shell)/placeholder-pages.test.tsx:7-16` and `components/layout/coming-soon.stories.tsx:23-26` assert the Jobs placeholder; both break when /jobs is replaced.
- `extraction-poller.ts` targets one extraction URL; a list refresh cannot reuse it unchanged.
- API has no sort parameter (`router.py:107-124`); column sorting across pages needs an API change or is not possible from the Studio.
- `router.py:128-130`: `total` counts all matches; `template_id`/`status` combined are AND (`:128`), status repeats are OR.

### Open questions
- Does `@szum-tech/design-system` export a Table component? Not verified.
- Does `packages/api-client` export a `listExtractions` operation and `ExtractionPage` schema? Only file names seen (`packages/api-client/src/generated/extractions/extractions.ts`); not read.
- Form filter needs a list of forms: the templates service exists (`listTemplates`), but no shared "all forms" option source was checked.
- Whether a status-multi filter UI component exists in the design system or the repo: none found in apps/studio.
