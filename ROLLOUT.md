# Rollout and rollback

Nothing here has been run. Every step is yours to start, in this order. The point is that
the public site never changes until step 3, and every step has a way back.

## Before you start (5 minutes, read-only)

1. **Back up the live content.**
   ```bash
   git clone https://github.com/gksingodiya95/Dramanest.git dramaupdates-live
   cd dramaupdates-live
   cp titles.json people.json news.json site.json ~/dramanest-live-backup/
   ```
   If you deployed the worker already, also `node scripts/export-backup.mjs`.
2. **Note the current Worker version**, so you can go back to it:
   ```bash
   npx wrangler deployments list
   ```
3. **Make the GitHub token** (fine-grained, only `gksingodiya95/Dramanest`, `Contents: Read and write`).
4. **Choose the admin password** — long, unique, not your GitHub or Cloudflare password.

## Order of deployment

### 1. Staging Worker (no domain, no cron, safe)

```bash
git checkout admin-panel-v2
npm install
npm run build
npx wrangler secret put ADMIN_PASSWORD --env staging
npx wrangler secret put GITHUB_TOKEN   --env staging
npm run deploy:staging
```

Open `https://dramanest-staging.<your-subdomain>.workers.dev/admin`. It reads and writes the
`admin-panel-v2` branch, so your live site cannot change from here.

Check: login → open an existing post → Preview → change nothing → Save → check the commit
appears on `admin-panel-v2`. Then import `samples/titles-import.csv` as drafts and delete them.

### 2. Merge the branch (still nothing live)

Open the pull request from `admin-panel-v2` into `main` and read the diff. Two things to look at:

- `titles.json`, `people.json`, `news.json`, `site.json` must have no content changes.
- `dist/` is not in git; only source is.

Merge when happy.

### 3. Production Worker

```bash
git checkout main && git pull
npm install
npm run build
npx wrangler secret put ADMIN_PASSWORD     # production secrets (separate from staging)
npx wrangler secret put GITHUB_TOKEN
npx wrangler deploy
```

`GITHUB_BRANCH` is `main` in `wrangler.jsonc`, so saves from now on go to `main` — where
Cloudflare builds the live site from.

Check, in this order:

1. `https://dramaupdates.com/` — the home page looks the same as before.
2. `https://dramaupdates.com/api/health` — `{"ok":true,"configured":{"password":true,"githubToken":true,...}}`.
3. `https://dramaupdates.com/admin` — log in from your phone.
4. Create a **draft** post, save, confirm it is not on the site. Then publish it and confirm
   the site updates within 1–2 minutes.

### 4. Cron (scheduled publishing)

The cron is declared in `wrangler.jsonc` and starts with the deploy. Test it:

1. Create a draft with a publish time two minutes from now.
2. Wait a few minutes, then `npx wrangler tail` (or check the post). The cron runs every
   15 minutes, so allow up to 15 minutes plus the build time.
3. If nothing happens: check `wrangler tail` for `cron publish`, and that `drafts.json` in
   the repo has the record with `publishAt`.

## Rollback

| What went wrong | Do this |
|---|---|
| The new admin does not work, site is fine | `npx wrangler rollback` (back to the previous Worker version) — the site and the old admin page come back immediately. Content already saved stays in git history; nothing is lost. |
| A deploy broke the public pages | Redeploy the previous commit: `git revert <merge commit>` → `npm run build` → `npx wrangler deploy`. The JSON data is untouched. |
| Bad content was saved | Admin → Settings & backup → Show automatic backups → Restore the snapshot from before the change. Or `node scripts/restore-local.mjs <backup.json>` then commit and deploy. |
| A scheduled post went out by mistake | Move it back to draft in the admin and save. |
| Token leaked | Revoke it on GitHub, `npx wrangler secret put GITHUB_TOKEN` with a new one. The public site is unaffected. |

`wrangler rollback` only changes code, never your content. `deployments list` shows the versions to choose from.

## Reverting the admin entirely

If you decide against it, checking out the commit before `admin-panel-v2` and deploying
restores the previous site exactly: the previous `admin.html` is in git history, and the new
files (`worker.js`, `lib/`, `scripts/`, `tests/`, `admin-core.js`) are simply unused.
