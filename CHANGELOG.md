# Changelog

## admin-panel-v2 (this branch)

Built on Golu's `Dramanest-upgraded-v2.zip`, with the repo's current content merged in.


### QA + security audit (2026-12-12)
- A save can no longer leave a title's cast pointing at a deleted actor (`DANGLING_CAST`).
- A photo that a post still shows can no longer be deleted (`IMAGE_IN_USE`).
- Restore uses the same empty-collection confirmation as a save, and validates `drafts.json`.
- `BACKUP_KEEP` now keeps exactly that many backups; the cron backs up before it publishes.
- A scheduled draft that fails validation stays queued instead of being dropped.
- Previews no longer leak into each other; `logout` checks the request origin.
- `year`, `episodes` and `hue` must be numbers; release/news/born dates must exist on the calendar.
- An import row whose date, status or number cannot be read is rejected (it used to import defaults).
- The Worker refuses to run without `GITHUB_BRANCH` instead of falling back to `main`.
- Admin CSS: hidden panels stay hidden, secondary/danger buttons are styled, checkbox width fixed.
- Tests: 46 (21 API/security regressions, 2 environment, 1 headless-Chrome UI).

### Admin panel
- Rebuilt `admin.html` as one page: Dramas & Movies, Actors, News, Images, Import, Settings & backup.
- Manual create/edit with every field, inline validation, duplicate and delete.
- Multi-photo upload from a phone (camera roll, several at once), resized in the browser.
- Bulk actions: publish, move to draft, schedule, set one field, delete.
- Drafts stored in `drafts.json`; the build never reads them.
- Scheduled publishing via the Worker cron, idempotent (a due draft is published once).
- Image manager: used/unused, replace everywhere, delete unused.
- Real preview: `/api/preview` renders with the same templates and CSS as the public site.
- CSV / XLSX / JSON import with column mapping, check-before-import and sample files.
- Automatic JSON backup in `backups/` before every write, plus export and one-click restore.
- Site settings (name, tagline, URL, contact email, AdSense, featured title).

### Worker (`worker.js`)
- Password login with HMAC-signed HttpOnly cookie (8h), logout, rate limiting.
- Origin check on POST, full server-side validation of every record and image path.
- Commit via the GitHub Git Data API: one commit per save, conflict detection (`409`).
- `/api/health`, `/api/data`, `/api/images`, `/api/preview`, `/api/export`, `/api/backups`, `/api/restore`.
- Cron publish hardened: missing `drafts.json`, invalid records and duplicates no longer break it.
- Optional `BACKUP_MODE=off` / `BACKUP_KEEP=20`.

### Build and layout
- Page templates moved to `lib/render.mjs`, shared by `build.js` and the preview endpoint.
  Verified: the generated public pages are unchanged.
- `build.js` is ESM (`package.json` `type: module`), copies `admin-core.js` into `dist/assets/`.
- `robots.txt` also disallows `/admin` and `/api/`.
- Removed the unused `netlify.toml`; this site deploys to Cloudflare Workers.
- Added `.gitignore`, `.dev.vars.example`, `drafts.json`, `samples/`, `scripts/`, `tests/`.

### Security
- The live admin page stored a GitHub token in `localStorage` and called GitHub from the browser.
  That path is gone: the browser talks only to `/api/*`, the token stays in Worker secrets.

### Not changed
- Public templates, CSS, URLs, SEO files and every existing record.
