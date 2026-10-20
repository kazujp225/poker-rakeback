# Performance / UX change: local CI verification

Date: 2026-10-20 (JST)

Workflow reviewed: `.github/workflows/ci.yml` (`quality` and `schema`). This record describes a local reproduction; it is not a GitHub Actions run.

## Completed

| Workflow check | Local result |
| --- | --- |
| Tracked credential / production database URL scan | Passed; same workflow patterns, filenames only on detection |
| Lockfile / generated declaration diff before build | Passed (`package-lock.json`, `next-env.d.ts`, `tsconfig.json`) |
| `npm run lint:hooks` | Passed under Node 22.17.0 |
| `npm run typecheck:qa` | Passed under Node 22.17.0 |
| `npm run typecheck` | Final frozen source passed under Node 22.17.0 |
| `npm test` | Final frozen source: 1,947 passed, 230 skipped under Node 22.17.0 |
| `node scripts/check-migration-sql.mjs` | Passed (RLS coverage and concurrent-index isolation) |
| `npm run test:qa-data-safety` | 64 passed under Node 22.17.0; mock / safety-guard suite |

## Build isolation

Production build uses the canonical `npm run build` with CI's `AUTH_URL` / test-only secret and Node 22.17.0. `NEXT_DIST_DIR=.next/ci-performance` isolates its artifacts from the running development server. Database URLs are explicitly overridden to an unreachable loopback build-only database, so this check does not contact the configured application database. The login prerender assertions must inspect this isolated build's HTML, rather than the development `.next` artifact.

Production build passed (88 static routes generated). The existing login-prerender assertion script passed against `.next/ci-performance/server/app/login.html`; only its artifact path was redirected in memory. Post-build declaration / lockfile diff passed.

Build warnings: existing multiple-workspace-lockfile warning; `jose` CompressionStream / DecompressionStream Edge Runtime warnings; Next.js ESLint-plugin detection warning. They did not fail the build.

## Isolated database verification

The user subsequently authorized a disposable CI database environment. Existing PostgreSQL on port 5432 and the unrelated Supabase stack were left untouched.

- Image: workflow-pinned `postgres:16-alpine@sha256:cf78e76683b9ca8c5733cbbdce6c9262b45b6767934dd0a95e671f9a0fc20685` (already cached).
- Owned container `poker-ci-performance-schema`: loopback port 55432, database `poker_rakeback_ci`.
- Owned container `poker-ci-performance-e2e`: loopback port 5433, workflow-named isolated concurrency databases and `poker_rakeback_test`.
- Strict migrations succeeded for all six isolated databases. `NODE_ENV=development` and empty `RENDER` were explicitly set for local migration guards. The initial attempt failed closed at the production-TLS preflight due to ambient environment settings; it made no database changes.
- `npm run db:schema:check`: passed, no difference detected.
- Workflow's explicit PostgreSQL concurrency test command (`--no-file-parallelism`, 16 test files): **229 passed**, Node 22.17.0, 12.50 seconds.
- No production database, real credentials, existing local database, or unrelated Docker service was used.

## Final frozen-source rerun

After all application edits and independent reviews were completed, the snapshot was refreshed from the frozen workspace. Final Node 22.17.0 application typecheck, QA typecheck, hook lint, migration SQL checks, schema drift, QA safety 64 tests, production build, and login prerender assertions passed. Full unit suite: **1,947 passed / 230 skipped**. PostgreSQL workflow suite: **229 passed** in 11.10 seconds across all 16 files. The original workspace lockfile / declaration files remained clean.

Two harness preparation issues were corrected without changing application code or assertions: the public tracked `.env.example` was explicitly copied after the broad `.env*` exclusion, and new empty `*_final` concurrency databases were created instead of deleting baseline fixtures. I-07 and ledger-audit tests require fresh databases; a rerun against their existing baseline fixtures is not equivalent to CI. No database was dropped and no container was removed.

## Smoke journeys

The existing E2E launcher removes ambient environment overrides and uses its own `.next` directory. To protect the active development server, tests run from a `/tmp/poker-ci-performance-e2e.*` source snapshot with `.env*`, `.git`, uploads, and build artifacts excluded, using existing dependencies through a symlink. Its Git repository is independent. The E2E process uses port 3201 and only the owned disposable database at loopback 5433. The harness performs its normal guarded reset / migration / seed before each shard.

Baseline snapshot results: shard 1 finished with **29 passed / 1 failed**. `tests/content-language-switch.spec.ts` PrimePoker Japanese body at 320px detected a closing-parenthesis glyph outside the content box (`horizontalFit=false`, `clipped=true`, page width itself fits). Failure is reported to the parent; no assertion was relaxed. Log: `/tmp/poker-ci-performance-smoke-1.log`. Shard 2 finished with **27 passed / 1 failed**: `tests/home-stats-layout.spec.ts`, Japanese 320px monthly playtime uses two lines where one is required; no clipping or horizontal overflow was detected. Log: `/tmp/poker-ci-performance-smoke-2.log`. Shard 3 passed **30/30**, shard 4 passed **15/15**. Baseline total: **101 passed / 2 failed**, all four shards executed. Logs: `/tmp/poker-ci-performance-smoke-{1,2,3,4}.log`. Both narrow-layout failures were minimally corrected by the independent UI reviewer; the final-source results are recorded below.

The baseline snapshot predates the final shop-floor generation guard and pending-buyin batching changes. The final affected checks were rerun against the completed revision; baseline results alone are not a final CI approval.

Final frozen-source (`11a9091f`) four-shard run completed: **30/30**, **27/28**, **30/30**, **15/15**. The only failure was Home maximum balance in English at 375px (`clipped=true`, one line). The UI owner changed two layout class attributes from the 375px breakpoint to the standard 640px `sm` breakpoint. No calculation, link, or test assertion changed. The corrected Home specification then passed **2/2**, covering both balances, Japanese / English, and 320 / 375 / 639 / 640 / 768 / 1024 / 1440px. Thus all **103 distinct smoke cases** have successful results: 102 cases from the complete four-shard run, with its sole failing case replaced by the successful affected-spec rerun (the already-passing normal-balance case also reran). At that verification stage the complete four-shard command had exited nonzero; the later complete post-fix reruns and final exit-zero result are recorded below.

Logs: `/tmp/poker-ci-performance-final-smoke-{1,2,3,4}.log`, `/tmp/poker-ci-performance-final-home.log`. The owned container identity / loopback port were rechecked before each guarded harness launch. The final Home-only application typecheck, canonical production build, and login prerender assertions also passed; the full unit, SQL, QA, and PostgreSQL successes above apply to the frozen source before that two-attribute layout adjustment.

## Reproduction limits

- `npm ci` was not run: dependency installation was excluded; existing installed dependencies were used.
- `act` is not installed, so GitHub runner orchestration and Ubuntu-specific behavior are not reproduced.
- No browser installation was needed; an existing Chromium installation is available.
- This is a local reproduction, not a GitHub Actions status. Final frozen-source application typecheck and complete unit-suite results are reported above.

## Performance changes and measurements

Parent agent measurements and implementation review establish the following scope; live database query counts and production request durations were not profiled.

- Initial dashboard player loading uses a lightweight total + latest-five summary instead of the full list with per-player history / balance work. The existing detailed list is loaded when its dialog opens.
- Dashboard promotion loading requests `documents=deferred`, avoiding eager signed-document URL generation. Private document authorization remains at the document endpoint.
- Pending buyins filter pending records and share same-session eligibility work, with at most four concurrent logical reads. Unit tests verify this bound; it is not a measured SQL-count reduction.
- Player room loading runs the two independent room / live-session reads concurrently. It selects only displayed room fields, uses an active-table `_count`, groups live sessions by room ID in the database, and scopes both reads to the requested room on detail pages.
- Admin product refresh uses one authorized GET bundle, loading products and rooms concurrently on the server. Existing cards remain visible during refresh; a failed refresh disables stale mutation controls until a successful retry.
- Public image registration checks use one parameterized SQL query with `EXISTS` branches rather than three or four separate model requests. Registration is rechecked on every server request, including a transformed-image cache hit.

Same preexisting public PNG, measured by parent / image agent:

| Variant | Response bytes | Cold response | Warm responses |
| --- | ---: | ---: | ---: |
| Original PNG | 3,488,981 | 4,666 ms | Not recorded |
| 480px WebP | 35,272 | 3,623 ms | 264 / 209 ms |
| 160px WebP | 6,754 | 2,738 ms | 199 ms |

Requests were measured without browser cache. The initial original-image download / transformation can still take several seconds. These figures demonstrate one existing image, not a universal latency guarantee. No production database writes were performed for measurement.

Parent also reports desktop / 375px dashboard screenshots, native details expansion, participant dialog checks, and independent review of shop-floor response-race protection. Those manual checks are distinct from the automated CI results above.

## Retained verification environment

Both newly created containers have `AutoRemove=false`. After verification they were stopped and retained, with their databases intact. No database was dropped, no container was removed, and existing local / production databases were untouched. The source snapshot and logs remain available for review.

## Complete post-fix smoke command

A new complete four-shard command after the final Home fix passed 30 + 28 + 30 + 14 cases, but its last zoom-navigation case timed out waiting 30 seconds for `/login` DOM content loading, so that command exited **1**. The trace shows `/login` itself returned HTTP 200 in 42.5ms and all Next JavaScript chunks returned HTTP 200 in 6–90ms; the external Google Fonts stylesheet took 15,097ms. External stylesheet delay is a possible contributor, not a proven cause. No server heap / restart / application error appeared in the captured server log. The failure occurred before layout assertions. The existing test only disables HMR and does not invoke the existing external-network blocker. No timeout or assertion was altered.

The final unchanged-source complete four-shard rerun passed **30 + 28 + 30 + 15 = 103 / 103**, and the complete loop exited **0**. The previously timed-out zoom case passed in 14.1 seconds. No application code, harness, timeout, or assertion changed between these two runs. This provides a clean complete-command result while retaining the earlier intermittent navigation failure above; its root cause remains unproven. Logs: `/tmp/poker-ci-performance-verified-smoke-{1,2,3,4}.log`.

The final rerun used only the restarted owned `poker-ci-performance-e2e` container at 127.0.0.1:5433. It was stopped again afterward with `AutoRemove=false`, preserving all databases. No additional build / typecheck / PostgreSQL / QA reruns were needed because source code did not change.

## Final external-font dependency removal

After the measured 15,097ms external stylesheet response, the final change removes only the leading Google Fonts CSS `@import` from `globals.css`. Existing OS font fallbacks, declared font sizes, and line heights remain. This eliminates that external stylesheet dependency; it does not establish that the earlier navigation timeout had one exclusive cause. Independent review approved the one-line removal. Related date-input / security-header contracts passed **7/7**; the canonical production build and login prerender assertions passed again. The final 103-case smoke command passed against this last CSS-only revision: **30 + 28 + 30 + 15 = 103 / 103**, with the complete command exiting **0**. The previously intermittent zoom-navigation case passed in 8.0 seconds. Logs: `/tmp/poker-ci-performance-font-smoke-{1,2,3,4}.log`; business / PostgreSQL / QA tests were not repeated because those code paths did not change.

After the final font-revision run, the owned E2E container was stopped and retained again (`AutoRemove=false`); its databases remain intact. The schema container remained stopped throughout this UI-only validation. Final record: 1,947 unit tests passed / 230 skipped, 229 PostgreSQL tests passed, 64 QA safety tests passed, 7 directly related CSS / header contract tests passed, final build / prerender passed, and the final complete 103-case browser command exited zero.

## Pre-merge review follow-up

The GitHub Actions run for `8a999386` passed both `quality` and `schema`: https://github.com/premiumhuman-inc/poker-rakeback/actions/runs/39310442208 . A subsequent requested pre-merge review identified two additional error-path issues: an old shop owner's save completion could restart loading after an owner switch, and an image-registration database error was reported as image absence. Owner checks now guard read initiation and mutation UI continuations; unexpected image errors return a non-cacheable generic 500 while existing 404 / timeout 504 behavior remains.

Regression tests failed before these fixes and passed afterward. Node 22 checks passed: shop products / floor 7 tests, image route / variant / timeout 38 tests, and application typecheck. These checks used mocks and did not access or modify a database. An independent reviewer approved both changes. Full GitHub CI is rerun for the new commit; its result is recorded on PR #213 rather than assumed from the earlier run.
