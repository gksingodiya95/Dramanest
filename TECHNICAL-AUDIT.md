# DramaUpdates technical audit and repair report

**Audit date:** 12 December 2026  
**Repository:** `gksingodiya95/Dramanest`  
**Working branch:** `admin-release-safe-2026-12-12`  
**Production branch:** `main`  
**Production domain:** `https://dramaupdates.com`

## Safety boundary and outcome

This work was limited to the safe development branch. No changes were made to the production `main` branch, production Worker, Cloudflare DNS/routes, Netlify hosting configuration, secrets, or live deployment. No live content or image records were edited during these repairs.

The current safe branch is **not approved for a wholesale merge to `main`**. It already contains earlier content/configuration differences from production, including changes to `titles.json` and `people.json`, plus backup snapshots. Keep the PR open and review the complete branch diff separately before any release.

## Verified test results

GitHub Actions run: [`48981136972`](https://github.com/gksingodiya95/Dramanest/actions/runs/48981136972)

- `npm ci`: passed
- `npm run build`: passed; generated 37 pages
- `npm test`: **52 passed, 0 failed**
- SheetJS external script integrity hash check: passed
- SheetJS CDN CORS header check: passed (`access-control-allow-origin: *`)
- Mobile UI test at phone widths: passed
- GitHub Actions overall job: success

The first repair attempt exposed one test-only variable-scope error in the responsive UI test. That scope issue was corrected, and the final run above passed all 52 tests.

## What was fixed

The original seven failing tests were based on stale assumptions that the safe-branch fixture always contained 10 titles. The current safe-branch fixture contains 9 titles, while people and news contain 10 each. The tests now read the baseline counts from the checked-out fixture instead of hard-coding 10/11.

Updated test files:

- `tests/admin.test.mjs` — API data, import, and backup/restore expectations now use the actual fixture counts.
- `tests/qa.test.mjs` — backup, restore, scheduled-publish, and final fixture assertions use the actual baseline counts.
- `tests/ui.test.mjs` — responsive title-row assertion uses the actual title count; its expected-count variable is now in the correct scope.

No application content file was changed to make the tests pass. No failing test was deleted or disabled.

## Code and file responsibilities

| File / folder | Responsibility |
|---|---|
| `admin.html` | Phone-friendly admin interface, login, editing forms, imports, image manager, preview, backup tools and publish controls |
| `admin-core.js` | Shared field definitions, validation helpers, slug rules, CSV/XLSX/JSON row normalization and commit-payload construction |
| `worker.js` | Cloudflare Worker backend: authentication, session checks, GitHub API access, data reads, preview, commits, backups, restore, scheduled publishing and selected production publishing |
| `build.js` | Generates static HTML, sitemap and robots output in `dist/` |
| `lib/render.mjs` | Shared pure HTML renderers used by the static build and admin preview |
| `app.js` | Public browse filters, countdowns and copy controls |
| `style.css` | Public website styling |
| `site.json` | Website-wide settings |
| `titles.json` | Drama and movie records |
| `people.json` | Actor/person records |
| `news.json` | News records |
| `drafts.json` | Draft and scheduled records, excluded from public content output |
| `images/` | Local uploaded images referenced by content records |
| `backups/` | JSON snapshots written before admin data changes |
| `scripts/normalise-data.mjs` | Optional additive data-field normalizer; dry-run by default, writes only with explicit `--write` |
| `scripts/export-backup.mjs` | Downloads a full backup through the authenticated Worker API |
| `scripts/restore-local.mjs` | Explicit offline restore utility; writes local JSON and a pre-restore backup |
| `tests/` | Import, Worker API, mock GitHub, QA, security, publishing and browser UI tests |
| `.github/workflows/test.yml` | CI build and test workflow; also verifies the pinned spreadsheet CDN integrity/CORS |
| `wrangler.jsonc` | Cloudflare Worker, assets, variables, preview and staging configuration |
| `netlify.toml` | Legacy Netlify build and publish configuration |

## Data and publishing flow

1. The browser admin page calls the Worker API; it does not need a GitHub token in browser storage.
2. The Worker authenticates the admin session and reads the configured GitHub branch.
3. Save validates data, protects against emptying a collection without an explicit `DELETE` confirmation, checks actor/cast references and image use, writes a pre-change backup, then commits to the configured branch.
4. Draft records are kept in `drafts.json`; public static pages are built from published JSON only.
5. Scheduled publishing moves valid due drafts into the staging branch when a cron trigger is configured.
6. Selected production publishing reads the current production list, merges only the selected staging records into it, backs up the production state, and copies any referenced images that production lacks.

**Important safety behavior:** selected publishing is additive/update-only. It preserves existing production records that are not selected, including records absent from staging. It does not propagate staging deletions to production. A production deletion workflow would need a separate explicit, reviewed operation and is not part of this repair.

## Hosting and branch observations

- GitHub `main` is the production source branch.
- `admin-release-safe-2026-12-12` is the development/review branch.
- Cloudflare Worker `dramanest` is the production Worker associated with the custom domain. The audit found the production deployment serving static assets without the new Worker module/API.
- Cloudflare Worker `dramanest-staging` contains the Worker-backed admin implementation and is the isolated test target.
- The current Wrangler config keeps cron triggers empty for both the first production release and staging. Scheduled-publish code is tested, but no live cron was enabled by this repair.
- Netlify's legacy `dramaupdates` site remains present with a previously Ready published deployment. It was not changed or redeployed.
- The custom apex domain was observed routed to the Cloudflare production Worker. No DNS changes were made.

## Remaining release blockers / items for a separate approval

1. Do not merge the entire safe branch into `main` until its content diffs are reviewed. The safe branch is ahead of main and includes pre-existing changes to content data and supporting backup files.
2. Production Worker does not yet have the new Worker-backed admin API. Production deployment and secret setup remain separate release work.
3. Staging has no production-publish credential configured in the inspected setup; selected publish to production therefore remains intentionally unavailable until separately configured.
4. Staging cron triggers are empty. Enable only after deciding the intended staging schedule and confirming scheduled drafts should be published automatically.
5. The `www` DNS record was previously observed pointing to a placeholder address and no matching Worker route was found. Verify separately before changing it.
6. Netlify is retained as a legacy/backup hosting project; do not delete it until the Cloudflare production path and rollback plan are formally approved.

## Change log for this repair

- Updated test fixture expectations in `tests/admin.test.mjs`, `tests/qa.test.mjs`, and `tests/ui.test.mjs`.
- Corrected the responsive UI test variable scope after the first rerun.
- Updated README's generated-page description to avoid a stale fixed count and linked this report.
- No production code, live data, images, secrets, DNS, hosting settings, or deployments were changed.

**Final status:** Safe-branch automated verification is green: build passed and all 52 tests passed. Production remains untouched.
