# Review: Jobs List In Studio

**Branch:** feature/jobs-list
**Date:** 2026-12-26
**Verdict:** READY

Reviewed (round 3): HEAD `8423414` against `origin/main` (`c49a8df`), 65 files. Since round 2: PRs #81 and #82, Studio only (17 files).

## Spec compliance (spec-verifier)
22/22 AC met
| AC | Status | Evidence |
|----|--------|----------|
| AC1 | met | `apps/studio/app/(shell)/jobs/(list)/page.test.tsx:88`, `job-table.test.tsx:44,62` |
| AC2 | met | `job-table.tsx:76-82`: the file-name link is the row link the AC names; the other cells are not clickable |
| AC3 | met | `page.test.tsx:134,329` |
| AC4 | met | `job-pager.test.tsx:22,31,61`, `job-pager.stories.tsx` |
| AC5 | met | params, service and API tests |
| AC6 | met | API and params tests; `page.test.tsx:148-198` (also a form outside the first 100) |
| AC7 | met | `job-filters.test.tsx:21,52` |
| AC8 | met | `job-table.test.tsx` |
| AC9 | met | `test_repository_contract.py` (SQLite and fake) |
| AC10 | met | `job-list-params.test.ts` |
| AC11 | met | `test_api.py`, `test_repository_contract.py` |
| AC12 | met | `test_api.py` |
| AC13 | met | `test_repository_contract.py` |
| AC14 | met | `test_api.py` |
| AC15 | met | existing ordering tests |
| AC16 | met | `page.test.tsx:374,385`, `job-list.test.tsx:72,83`, `job-list.stories.tsx:61,68` |
| AC17 | met | `page.test.tsx:446`, `job-list.test.tsx:34,46`, `job-list.stories.tsx:123-384` |
| AC18 | met | `job-list-refresh.test.ts` (rules), `job-list-refresher.stories.tsx:116-323` (hook), `:618-916` (failed and unverified loads) |
| AC19 | met | `job-table.test.tsx` |
| AC20 | met | `make check`, `make openapi-check`, `generate:check` and the Studio checks pass on HEAD |
| AC21 | met | `test_repository_contract.py` (SQLite and fake) |
| AC22 | met, with a gap | `job-list-refresher.stories.tsx:122-195` (on the page), `:388-523` (jobs that left it); a job that returns is not announced, see Blockers |

- AC22 reading: the verifier counts the gap as accepted, because the spec's edge cases let a job drop out of a filtered page. They do not say its change may go unannounced; a stricter reading makes AC22 unmet.
- Out of scope / non-goal violations: no non-goal violations. Out of scope: `apps/api/Makefile` (CVE ignore, `a829402`), `specs/capabilities.yml` (`b73cf1d`, no task).
- Drift:
  - `plan.md:86` still asks about more than 100 forms; the code now looks up the selected one.
  - `plan.md` does not cover the lookup of departed jobs or refreshing through failed loads; `plan.md:16` says no client state is needed; `plan.md:18-19` disagrees with spec D7.
  - AC18: refreshing goes on while the load failed or the form filter is unverified, if the last trusted load had an unfinished job, even when all shown jobs are finished.
  - `tasks.md:53` (options limit) is outdated; `tasks.md:100,119` show the old `JobListRefresher` props; `tasks.md:98` lists `extraction-poller.test.ts`, which its change did not touch.
  - `sdd task check`: 3 missing-path in T6. Edits in spec, plan and tasks are uncommitted.

## Tests
- api: passed 1784/1784 · coverage 99% (target 95%) — pass
- @form-lens/studio: passed 646/646 unit, 510/510 Storybook · coverage 77.0% lines (target 70%) — pass
- @form-lens/api-client: passed 78/78 · coverage 100% (target 100%) — pass

## Constitution rules
Checked with `git diff origin/main HEAD`. The three-dot diff also shows workflow bumps, but they are already on `main`.
- DO NOT rename the `Check ✅` or `Audit 🔒` jobs — respected (no workflow differs from `main`)
- DO NOT edit `packages/api-client/src/generated` or `apps/api/openapi.json` by hand — respected (`generate:check` and `openapi-check` pass)
- DO NOT put a client-supplied regular expression anywhere but `patterns.py` — respected (none added in `apps/api/src`)
- DO NOT edit migration `v0001_initial.py` — respected (not in the diff)
- DO NOT change the uv version in only one place — respected (no Dockerfile or workflow differs from `main`)
- DO NOT expect Dependabot to bump the Spectral, oasdiff, pip-audit and `huggingface_hub` pins — respected (pins unchanged)
- DO NOT use `&&` for conditional rendering in the Studio — respected (all 14 added `&&` are boolean expressions)

## Audits
- python-reviewer (api): PASS — 0 critical, 0 major, 1 minor (round 1 result; `apps/api` is unchanged since)
  - Minor: commit subjects `JL-T<n>: ...` are not Conventional Commits
- frontend-reviewer (@form-lens/studio): FAIL — 0 critical, 1 major, 6 minor
  - Major: a departed job is forgotten once its lookup answers, so a new status it has when it returns is not announced, WCAG 4.1.3 (`apps/studio/features/extractions/hooks/use-job-list-refresh.ts:98-117`)
  - Minor: 12 story tests sleep 3.5 s of real time, about 42 s in total (`job-list-refresher.stories.tsx`)
  - Minor: when the filtered form is deleted, the filter form's key changes and unapplied picks are lost (`job-filters.tsx:46`)
  - Minor: `Promise.all` holds all departure announcements until the slowest lookup, up to 10 s (`use-job-list-refresh.ts:104`)
  - Minor: contrast below 4.5:1, WCAG 1.4.3, from `@szum-tech/design-system` (open from round 1)
  - Minor: Storybook a11y is `todo`, so violations do not fail the run (`apps/studio/.storybook/preview.tsx`)
  - Minor: each refresh prefetches the visible row links again (`job-table.tsx:76`)
- qa-engineer (extra check): PASS — 0 critical, 0 major, 2 minor (17/17 checks, production build, real API, 109 forms)
  - Minor: the form select lists only the first 100 forms (FR4); a later form can be filtered only through its URL
  - Minor: an error state with nothing unfinished before it stays until Retry
- typescript-rules (skill, @form-lens/api-client): PASS — 0 critical, 0 major, 0 minor (round 1 result; the package is unchanged since)

## Blockers

Fixed since round 2: a job that leaves the page is looked up and announced; refreshing continues after a failed refresh and focus is kept; a selected form outside the first 100 filters the list; the pager keeps focus after a window blur and on keyboard Previous into the error state.

## Warnings
- The announcement gap, in detail. Reproduced by the reviewer at component level: `?status=pending&status=completed` with another pending job (pending, leaves as running, returns as completed), and a deleted `?form=` with a failing lookup. From reading the code, not reproduced: a list of more than 20 jobs sorted by status can do the same, because a running job sorts after the pending ones. The table itself shows the right status; only the announcement is missing.
- FR4 above 100 forms: `tasks.md:53` accepts an incomplete select, but `plan.md:86` leaves the question to the owner. Answer it there.
- Row link prefetch: up to 20 extra `GET /v1/extractions/{id}` per refresh and open tab (round 2 measurement; the link is unchanged). `prefetch={false}` at `job-table.tsx:76` should remove them.

## Accepted

- a status change of a job that left the page and came back is not announced (`use-job-list-refresh.ts:98-117`) — frontend-reviewer · T5 — accepted: Finding 1 is a narrow case; the pillow CVE ignore and capabilities.yml have nothing sensible to fix.
- out of scope, `--ignore-vuln CVE-2026-137940` in `apps/api/Makefile` — spec-verifier · T5 — accepted: Finding 1 is a narrow case; the pillow CVE ignore and capabilities.yml have nothing sensible to fix.
- out of scope, `specs/capabilities.yml` changes — spec-verifier · no task — accepted: Finding 1 is a narrow case; the pillow CVE ignore and capabilities.yml have nothing sensible to fix.

## Verdict
NOT READY ❌ — nothing must be fixed; three acceptable blockers need a fix or the user's acceptance.
- `/sdd:implement T5`: keep the last status of a departed job after its lookup and compare it when the job returns, or accept. Reasonable to accept: the case is narrow and the table is correct.
- Accept or move out the `apps/api/Makefile` change. Recommended to accept: the ignore is commented with its removal condition.
- Accept or move out the `specs/capabilities.yml` change. Recommended to accept: it is SDD tooling configuration.

Before merging PR #78 (not blockers of this review):
- It is a draft, conflicts with `main` and has no CI run on HEAD. Merge `origin/main`; conflicts: `placeholder-pages.test.tsx` (keep the deletion) and `extraction.service.test.ts` (keep the feature's tests, with `test()` as on `main`). Then run the checks again.
- Give it a Conventional Commits title (`feat: ...`); it is now `Feature/jobs list`.
- Fix the drift listed above and commit the spec, plan and tasks edits.
