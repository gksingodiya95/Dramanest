// QA audit regressions that need their own Worker environment (task #2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startStack, ROOT } from './helpers.mjs';
import { commitFiles } from '../admin-core.js';

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

async function snapshot(S) {
  const d = (await S.api('data')).body;
  const data = {};
  for (const type of ['titles', 'people', 'news', 'ratings']) {
    data[type] = [...(d['drafts.json']?.[type] || []).map(x => ({ ...x, _draft: true })), ...d[`${type}.json`]];
  }
  return { head: d.head, site: d['site.json'], data };
}

test('BACKUP_KEEP is honoured exactly: two backups stay when the limit is two', { timeout: 150000 }, async () => {
  const S = await startStack({ vars: { BACKUP_KEEP: '2' } });
  try {
    await S.login();
    for (let i = 0; i < 4; i++) {
      const state = await snapshot(S);
      state.data.titles[0].rating = 6 + i / 10;
      assert.equal((await S.api('commit', { head: state.head, files: commitFiles(state) })).status, 200);
    }
    const list = (await S.api('backups')).body;
    assert.equal(list.length, 2, 'four saves under a limit of two leave two backups, not three');
    assert.ok(S.mock.state().files.has(list[0].path) && S.mock.state().files.has(list[1].path));
  } finally { await S.stop(); }
});

test('a due draft that cannot be published stays queued instead of vanishing', { timeout: 150000 }, async () => {
  const titles = JSON.parse(read('titles.json'));
  const drafts = JSON.parse(read('drafts.json'));
  const due = new Date(Date.now() - 60000).toISOString();
  drafts.titles.push(
    { ...titles[0], slug: 'qa-cron-good', title: 'QA Cron Good', publishAt: due },
    { slug: 'qa-cron-broken', title: '', type: 'Nope', release: '2026-01-01', publishAt: due },
  );
  const files = {
    'site.json': read('site.json'),
    'titles.json': read('titles.json'),
    'people.json': read('people.json'),
    'news.json': read('news.json'),
    'ratings.json': read('ratings.json'),
    'drafts.json': JSON.stringify(drafts, null, 2) + '\n',
    'images/seed.jpg': 'seed-image-bytes',
  };
  const S = await startStack({ files });
  try {
    await fetch(S.base + '/__scheduled?cron=*/15+*+*+*+*');
    await new Promise(r => setTimeout(r, 1000));
    const live = S.mock.json('titles.json');
    assert.equal(live.filter(t => t.slug === 'qa-cron-good').length, 1, 'the valid draft was published');
    assert.equal(live.some(t => t.slug === 'qa-cron-broken'), false, 'the broken draft was not published');
    const queued = S.mock.json('drafts.json').titles;
    assert.ok(queued.some(t => t.slug === 'qa-cron-broken'), 'the broken draft is still queued, not lost');
    assert.equal(queued.some(t => t.slug === 'qa-cron-good'), false, 'the published draft left the queue');
  } finally { await S.stop(); }
});
