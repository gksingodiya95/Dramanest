import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { makeRenderer } from '../lib/render.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const EVIL = '</script><script>alert(1)</script><img src=x onerror=alert(2)>';

test('names and headlines cannot break out of the page or its JSON-LD', () => {
  const data = { site: read('site.json'), titles: read('titles.json'), people: read('people.json'), news: read('news.json') };
  const R = makeRenderer(data);
  const pages = [
    [R.personPage({ ...data.people[0], name: EVIL }), 'name'],
    [R.newsPage({ ...data.news[0], title: EVIL }), 'headline'],
  ];
  for (const [html, key] of pages) {
    assert.ok(!html.includes('<script>alert'), 'no injected script tag');
    assert.ok(!html.includes('<img src=x'), 'no injected element');
    const ld = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1];
    assert.equal(JSON.parse(ld)[key], EVIL, 'structured data keeps the original text');
  }
});

test('the external spreadsheet script is pinned with an integrity hash', () => {
  const tag = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8').match(/<script src="https:\/\/cdn\.sheetjs\.com[^>]*>/)[0];
  assert.match(tag, /xlsx-0\.20\.3\//);
  assert.match(tag, /integrity="sha384-[A-Za-z0-9+/]{64}"/);
  assert.match(tag, /crossorigin="anonymous"/);
});

test('production deploy workflow is manual, main-only, and guards required secrets', () => {
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/deploy-production.yml'), 'utf8');
  assert.match(workflow, /workflow_dispatch:/);
  assert.match(workflow, /push:\s*\n\s+branches:\s+\[main\]/);
  assert.doesNotMatch(workflow, /^\s+pull_request:/m);
  assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'/);
  assert.match(workflow, /environment: production/);
  assert.match(workflow, /ref: main/);
  assert.match(workflow, /secrets\.CLOUDFLARE_API_TOKEN/);
  assert.match(workflow, /secrets\.PRODUCTION_ADMIN_PASSWORD/);
  assert.match(workflow, /secrets\.PRODUCTION_GITHUB_TOKEN/);
  assert.match(workflow, /test -n "\$CLOUDFLARE_API_TOKEN"/);
  assert.match(workflow, /test -n "\$ADMIN_PASSWORD"/);
  assert.match(workflow, /test -n "\$GITHUB_TOKEN"/);
  assert.match(workflow, /Verify existing production Worker secrets/);
  assert.match(workflow, /wrangler secret list/);
  assert.doesNotMatch(workflow, /wrangler secret put/);
  assert.match(workflow, /Verify production GitHub token has Contents write permission/);
  assert.match(workflow, /git\/refs/);
  assert.match(workflow, /token-permission-check-/);
});
