# Test report

Date: 2026-12-11 · branch `admin-panel-v2` · Node 22.23 · wrangler 4.173 · Chrome (headless)

Everything was tested locally. Nothing was deployed to Cloudflare and nothing was pushed to
the repo's `main`.

## Automated tests

```bash
npm test
```

Result: **20 tests, 20 passed** (`tests/import.test.mjs` 6, `tests/admin.test.mjs` 14).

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

## Not tested (needs your account)

- A real commit against `gksingodiya95/Dramanest` (the tests use the mock; the live call needs
  your token).
- A real `wrangler deploy` to your Cloudflare account, and the domain binding.
- A real phone camera upload (tested with a file picker in a desktop browser; the code uses the
  same `image/*` input, which opens the camera/roll on a phone).
- GitHub Actions / Cloudflare build, if you use either.
