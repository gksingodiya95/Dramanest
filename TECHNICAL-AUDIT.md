# DramaUpdates technical audit and repair report

**Audit date:** 12 December 2026 (updated after restore/deployment hardening)  
**Repository:** `gksingodiya95/Dramanest`  
**Release branch:** `production-admin-release-review` (merged via PR #3)  
**Production branch:** `main`  
**Production domain:** `https://dramaupdates.com`

## Safety boundary and outcome

A clean release branch was created from the then-current `main`, and PR #3 was merged after CI passed. The release added the admin panel, Worker API, build/render support, tests and protected deployment workflow. It did **not** change `titles.json`, `people.json`, `news.json`, `site.json`, existing image files or existing backup snapshots.

Production Worker `dramanest` is deployed and remains attached to `dramaupdates.com`. The production deployment workflow verified all required GitHub Environment secrets, verified the fine-grained GitHub token could create and delete a temporary branch, deployed the Worker, and successfully set `ADMIN_PASSWORD`, `GITHUB_TOKEN` and `PROD_GITHUB_TOKEN`. Netlify and DNS records were not changed. Scheduled publishing remains disabled because `triggers.crons` is an empty list.

## Verified test and deployment results

Latest successful production deployment workflow: [`48996315318`](https://github.com/gksingodiya95/Dramanest/actions/runs/48996315318)

- `npm ci`: passed
- `npm run build`: passed; generated 38 pages
- `npm test`: **57 passed, 0 failed**
- SheetJS external script integrity hash check: passed
- SheetJS CDN CORS header check: passed
- Mobile UI test at phone widths: passed
- Production secrets preflight: passed
- GitHub token Contents: Write verification: passed
- Production Worker deployment: passed
- Production Worker secrets configuration: passed

The latest deployment workflow also adds a live homepage, admin page and API health smoke test. See the current `deploy-production` Actions run for its final result.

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
| `worker.js` | Cloudflare Worker backend: authentication, session checks, GitHub API access, data reads, preview, commits, staging backups/restore, production backup listing/restore, scheduled publishing and selected production publishing/deletion |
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
| `.github/workflows/test.yml` | CI build and test workflow; also verifies the pinned spreadsheet CDN integrity/CORS |\n| `.github/workflows/deploy-staging.yml` | Builds and deploys only the staging Worker from the approved staging branch |\n| `.github/workflows/deploy-production.yml` | Main-branch production deploy after tests, secret and token checks; configures Worker secrets and smoke-tests live pages/API |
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

## Production restore and deployment hardening (12 December 2026)

- Added authenticated `GET /api/production-backups`, which lists JSON backups from the configured production branch using `PROD_GITHUB_TOKEN`.
- Added authenticated `POST /api/restore-production`. It requires the exact confirmation `RESTORE MAIN`, validates the selected snapshot, requires an additional typed `DELETE` confirmation if a collection would be emptied, snapshots the current production state first, then restores the selected backup to production `main`.
- Added a separate Main Website backup section in Admin → Settings & backup. It does not mix staging backups with production backups.
- Added `.github/workflows/deploy-production.yml`: manual dispatch only, only when the selected ref is `main`, full build/test before deploy, and a preflight check for all required environment secrets.
- The Staging Worker was redeployed successfully with the new restore API. Cloudflare confirms its `ADMIN_PASSWORD`, `GITHUB_TOKEN`, and `PROD_GITHUB_TOKEN` secret bindings remain present.
- New isolated mock-GitHub tests verify production backup listing, typed confirmation, restore of the exact prior data, creation of a fresh safety snapshot, and staging isolation.
- Latest CI run `48990476974`: build passed (35 generated pages), **56 tests passed, 0 failed**, mobile UI test passed, and SheetJS integrity/CORS checks passed.
- Latest Staging deployment run `48990476941`: success.
- Production `main` remains unchanged at `a50f96f1202ddcb92bf6c1342ab9236b2f9fc66c`; no production Worker deploy, DNS edit, live Drama deletion, or restore was performed.

### Still required before any production release

1. Configure GitHub Environment `production` with required reviewers/approval protection. Merely naming an Environment in YAML does not itself guarantee approvals.
2. Add its secrets: `CLOUDFLARE_API_TOKEN`, `PRODUCTION_ADMIN_PASSWORD`, and a repository-scoped fine-grained `PRODUCTION_GITHUB_TOKEN` with Contents: Read and write.
3. The existence of Cloudflare's `PROD_GITHUB_TOKEN` binding on staging is confirmed, but its secret value and effective GitHub write permission are not visible to this audit. The automated tests use a mock token, not the real production credential.
4. Review the full staging-vs-main content diff before merging. The PR remains open and unmerged.

## Change log for this repair

- Updated test fixture expectations in `tests/admin.test.mjs`, `tests/qa.test.mjs`, and `tests/ui.test.mjs`.
- Corrected the responsive UI test variable scope after the first rerun.
- Updated README's generated-page description to avoid a stale fixed count and linked this report.
- No production code, live data, images, secrets, DNS, hosting settings, or deployments were changed.

**Final status:** Safe-branch build, tests, and Staging deployment are green. Production restore/deploy code is prepared but production release remains gated on GitHub Environment protection, production secrets, real-token permission verification, and content-diff review. Production remains untouched.
