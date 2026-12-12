# Test report

Date: 2026-12-11 · branch `admin-panel-v2` · Node 22.23 · wrangler 4.173 · Chrome (headless)

Everything was tested locally. Nothing was deployed to Cloudflare and nothing was pushed to
the repo's `main`.

## Automated tests

```bash
npm test
```

Result: **46 tests, 46 passed** (`tests/import.test.mjs` 7, `tests/admin.test.mjs` 15, `tests/qa.test.mjs` 21, `tests/qa-env.test.mjs` 2, `tests/ui.test.mjs` 1).

The API tests start the real `worker.js` under `wrangler dev` and point it at an in-memory
mock of the GitHub REST API (`tests/mock-github.mjs`), so the full login → save → commit →
cron → restore path runs without touching the real repository.

| # | What was tested | Result |
|---|---|---|
| 1 | `/api/health` works logged out and reports configuration | pass |
| 2 | Wrong password → 401; right password → HttpOnly, SameSite=Strict cookie, no `Secure` on http (so local testing works) | pass |
| 3 | Logged-out `/api/data` → 401 | pass |
| 4 | `/api/data` returns all data files, head and branch | pass |
| 5 | Preview returns the real page: title, `assets/style.css`, rating, cast block | pass |
| 6 | Rating 44 is rejected by the server; the repo does not move | pass |
| 7 | Save from an old head → 409 (no overwrite) | pass |
| 8 | Cross-site POST (foreign `Origin`) → 403 | pass |
| 9 | CSV + XLSX + JSON import committed: 1 CSV row live, 3 rows as drafts, 2 news live, image blob written, backup written, image listed | pass |
| 10 | Scheduled draft published by the cron, draft removed from the queue, second cron run is a no-op | pass |
| 11 | Export contains every record; backup list; restore returns the content to the earlier state | pass |
| 12 | Duplicate URL name rejected | pass |
| 13 | `admin.html` contains no token, no `api.github.com`, no `localStorage.setItem`, no `Authorization` | pass |
| 14 | Public build has no drafts and no admin text in the home page | pass |

### Imports (real files from `samples/`)

| File | Rows | Result |
|---|---|---|
| `samples/titles-import.csv` | 3 | 2 ready, 1 rejected (`rating must be between 0 and 10`), genres split, cast parsed, date and year derived |
| `samples/titles-import.xlsx` | 3 | 2 ready, 1 rejected (missing title); Excel date cell `2026-12-01` read correctly, numbers preserved |
| `samples/news-import.json` | 2 | both ready, multi-paragraph body kept |

Duplicates: a row whose URL name already exists is rejected, never merged over the existing post.
The CSV templates for all three types survive their own validator (round-trip test).

## Browser test (real UI, real Worker, mock GitHub)

Run with headless Chrome against `wrangler dev` at a phone and a desktop viewport:

1. `/admin` shows the login screen. — ok
2. Login → six tabs: Dramas & Movies, Actors, News, Images, Import, Settings & backup. — ok
3. `+ New` → filled title, release date, genres, synopsis; the header updates as you type. — ok
4. Uploaded a photo through the file picker; it was resized to JPEG and shown immediately. — ok
5. `Preview` opened a modal iframe showing the real title page with the photo, rating and cast. — ok
6. `Save changes` → `Saved · <sha>`; the record went to `drafts.json`, the image to `images/`. — ok
7. Switched the post to `Published` and saved again → the record appears in `titles.json`. — ok
8. Import tab → uploaded `samples/titles-import.csv` → 14 columns detected and matched → "2 ready · 1 with problems · 1 skipped", with the rating problem on row 4. — ok
9. Phone viewport (390×844): one column, tabs scroll horizontally, the form is usable one-handed. — ok
10. Console: only the expected 401 before login, a favicon 404 and the sandboxed-iframe script note; no page errors.

## Build check

`node build.js` produces 38 pages. Compared against the live site's build (repo `main`),
the public pages are identical apart from whitespace, before and after the refactor.
`scripts/normalise-data.mjs` was tested on a copy: it is idempotent (second run says
"nothing to change") and leaves every public page identical.


## Final QA + security audit (2026-12-12)

`npm test`: 46 tests, 46 passed. `node build.js`: 38 pages. Every bug below has a regression
test that fails on the code before the fix.

| Area | Result | Evidence |
|---|---|---|
| 1. Create/edit/delete News, Titles, People, drafts | pass | `tests/admin.test.mjs` (import + publish + delete), `tests/qa.test.mjs` (actor add/delete, partial payload) |
| 2. Images: upload, preview, replace, delete, limits, `IMAGE_PATH` | pass | base64 size limits, path traversal and data-file deletion refused; a deleted photo can no longer be one a post still shows (`IMAGE_IN_USE`) |
| 3. Scheduled publishing: `publishAt`, cron, once-only, drafts invisible | pass | cron test publishes once, a second run is a no-op, drafts never reach `dist/`, a broken due draft stays queued instead of being dropped |
| 4. Auth: cookie flags, 8h expiry, HMAC, rate limit, CSRF, route coverage, no secrets | pass | HttpOnly/SameSite=Strict/Path=/api/Max-Age=28800; forged/expired/foreign cookie → 401; 8 failures → 429; every data route 401 without a session; cross-site POST and logout → 403; no secret in any response |
| 5. Backups before every save, listable, restore validated, `BACKUP_KEEP` | pass | backup written by saves *and* by the cron; restore validates every file including `drafts.json`; the limit is honoured exactly |
| 6. Mobile + admin UI | pass | headless Chrome at 390×844 and 320×568: no sideways scroll, one column, six tabs, hidden panels stay hidden, secondary/danger buttons styled (`tests/ui.test.mjs`) |
| 7. Data-integrity guard | pass | empty collection needs `confirmEmpty` on save *and* on restore; a missing file is untouched; data files cannot be deleted |
| 8. GitHub targeting | pass | every non-GET call is a blob/tree/commit plus one fast-forward of the configured branch; no ref creation, no merge; with `GITHUB_BRANCH` unset the Worker refuses to run instead of falling back to `main` |

Bugs found and fixed in this audit:

1. Deleting an actor still listed in a title's cast left a dangling cast entry (and the actor's
   filmography entry silently disappeared). A save that would leave one is now refused with
   `DANGLING_CAST`, naming the posts.
2. Deleting an image still shown by a post was allowed. Now refused with `IMAGE_IN_USE`.
3. Restoring a backup whose collection was empty could wipe that collection with no warning.
   Restore now applies the same `confirmEmpty` guard as a save, and validates `drafts.json`.
4. `BACKUP_KEEP` kept one backup too many (2 saved 3). The limit is now exact.
5. The cron published without taking a backup first. It now backs up (and prunes) like a save.
6. A due draft that failed validation was removed from `drafts.json` and lost. It now stays
   queued and is reported in the cron log.
7. A preview wrote its draft into the shared 30-second data cache, so the next preview showed the
   previous preview's post in "related"/"news" lists. Previews now work on copied lists.
8. `logout` had no origin check: a cross-site page could log the editor out. It now requires the
   same origin as every other POST.
9. `year`, `episodes` and `hue` were never validated and are printed into the page unescaped
   (`<p>… ${t.year}</p>`, `style="--h:${t.hue}"`), so a crafted save could put HTML into every
   page that shows the title. They must now be numbers. Release/date/date-of-birth must be real
   calendar dates (2026-02-31 was accepted and rolled over to 3 March).
10. The import reported problems like "release date is not a date" but never used them: the row
    was imported with the `blank()` default (today's date, status Upcoming) instead. Problems
    now reject the row.
11. With `GITHUB_BRANCH` unset the Worker silently read and wrote `main`. It now refuses.
12. Admin CSS: `#imagesView` and `#importView` are `hidden` but `.card { display:flex }` overrode
    `[hidden]`, so two empty cards were rendered on every tab; `.btn-ghost` and `.btn-danger`
    had no rule at all, so "Delete" looked like "Save". Both fixed in `admin.html`.

## Not tested (needs your account / the real account)

- A real commit against `gksingodiya95/Dramanest` (the tests use the mock; the live call needs
  your token).
- A real `wrangler deploy` to your Cloudflare account, and the domain binding.
- A real phone camera upload (tested with a file picker in a desktop browser; the code uses the
  same `image/*` input, which opens the camera/roll on a phone).
- GitHub Actions / Cloudflare build, if you use either.
- The login rate limit is kept in Worker memory per isolate: it resets on a cold start and is not
  shared between isolates.
- A session cookie cannot be revoked server-side before its 8 hours are over (stateless HMAC).
- The staging Worker has `crons: []`, so scheduled publishing cannot be observed there (by design).
- Real phone camera upload still needs a phone.
- No Cloudflare credentials in the sandbox: staging was only checked over plain HTTP.
