# Changelog

## admin-panel-v2 (this branch)

Built on Golu's `Dramanest-upgraded-v2.zip`, with the repo's current content merged in.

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
