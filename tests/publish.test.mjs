// Production publishing integration tests: staging and main are isolated mock branches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startStack } from './helpers.mjs';

const makeTitle = (source, slug, title, poster = '') => ({
  ...source,
  slug,
  title,
  poster,
  thumb: poster,
  gallery: [],
  seoTitle: title,
  seoDesc: 'Automated isolated publish integration test.',
});

test('selected publish changes only the chosen production post, snapshots main and copies its image', async t => {
  const S = await startStack({
    mockBranches: ['staging'],
    vars: {
      GITHUB_BRANCH: 'staging',
      PROD_GITHUB_BRANCH: 'main',
      PROD_GITHUB_TOKEN: 'test-token',
    },
  });
  t.after(() => S.stop());
  await S.login();

  const productionBefore = S.mock.json('titles.json', 'main');
  const originalHead = S.mock.state('main').ref;
  const stagingBefore = S.mock.json('titles.json', 'staging');
  const selected = makeTitle(stagingBefore[0], 'qa-selected-live-post', 'QA Selected Live Post', 'images/qa-selected-live-post.jpg');
  const notSelected = makeTitle(stagingBefore[1], 'qa-not-selected-live-post', 'QA Not Selected Live Post');
  const imageBase64 = Buffer.alloc(192, 37).toString('base64');
  const saved = await S.api('commit', {
    head: (await S.api('data')).body.head,
    files: [
      { path: 'titles.json', content: JSON.stringify([selected, notSelected, ...stagingBefore], null, 2) + '\n' },
      { path: 'images/qa-selected-live-post.jpg', content: imageBase64 },
    ],
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));

  const wrongConfirm = await S.api('publish', { confirm: 'yes', items: [{ type: 'titles', slug: selected.slug }] });
  assert.equal(wrongConfirm.status, 400);
  assert.equal(S.mock.state('main').ref, originalHead, 'confirmation failure cannot touch production');

  const published = await S.api('publish', { confirm: 'PUBLISH', items: [{ type: 'titles', slug: selected.slug }] });
  assert.equal(published.status, 200, JSON.stringify(published.body));
  assert.equal(published.body.branch, 'main');
  assert.deepEqual(published.body.published, [{ type: 'titles', slug: selected.slug }]);

  const productionAfter = S.mock.json('titles.json', 'main');
  assert.equal(productionAfter.length, productionBefore.length + 1);
  assert.ok(productionAfter.some(x => x.slug === selected.slug), 'selected post reaches production');
  assert.ok(!productionAfter.some(x => x.slug === notSelected.slug), 'unselected staging post stays out of production');
  assert.ok(productionBefore.every(old => productionAfter.some(now => now.slug === old.slug)), 'all unrelated production posts remain');
  assert.equal(S.mock.json('titles.json', 'staging').length, stagingBefore.length + 2, 'publish does not alter staging');

  assert.match(published.body.backup, /^backups\/.+\.json$/);
  const backupRaw = S.mock.state('main').files.get(published.body.backup);
  assert.ok(backupRaw, 'production backup is committed');
  const backup = JSON.parse(backupRaw);
  assert.equal(backup.head, originalHead);
  assert.deepEqual(backup.files['titles.json'], productionBefore, 'backup contains the exact pre-publish production list');

  const copiedImage = S.mock.state('main').files.get('images/qa-selected-live-post.jpg');
  assert.equal(copiedImage, 'base64:' + imageBase64, 'referenced image is copied to production as base64');
});

test('production publish rejects drafts and invalid selections without changing main', async t => {
  const S = await startStack({
    mockBranches: ['staging'],
    vars: { GITHUB_BRANCH: 'staging', PROD_GITHUB_BRANCH: 'main', PROD_GITHUB_TOKEN: 'test-token' },
  });
  t.after(() => S.stop());
  await S.login();
  const originalHead = S.mock.state('main').ref;
  const data = (await S.api('data')).body;
  const draft = { ...data['titles.json'][0], slug: 'qa-unpublished-draft', title: 'QA Unpublished Draft' };
  const draftData = { ...data['drafts.json'], titles: [draft] };
  const saveDraft = await S.api('commit', {
    head: data.head,
    files: [{ path: 'drafts.json', content: JSON.stringify(draftData, null, 2) + '\n' }],
  });
  assert.equal(saveDraft.status, 200, JSON.stringify(saveDraft.body));

  const draftPublish = await S.api('publish', { confirm: 'PUBLISH', items: [{ type: 'titles', slug: draft.slug }] });
  assert.equal(draftPublish.status, 400);
  assert.match(draftPublish.body.error, /missing from the staging live list/i);
  assert.equal(S.mock.state('main').ref, originalHead);

  const invalid = await S.api('publish', { confirm: 'PUBLISH', items: [{ type: 'unknown', slug: 'valid-slug' }] });
  assert.equal(invalid.status, 400);
  assert.equal(S.mock.state('main').ref, originalHead);
});

test('production publish reports missing production credentials as 503 without touching main', async t => {
  const S = await startStack({
    mockBranches: ['staging'],
    vars: { GITHUB_BRANCH: 'staging', PROD_GITHUB_BRANCH: 'main', PROD_GITHUB_TOKEN: undefined },
  });
  t.after(() => S.stop());
  await S.login();
  const originalHead = S.mock.state('main').ref;
  const data = (await S.api('data')).body;
  const missing = await S.api('publish', { confirm: 'PUBLISH', items: [{ type: 'titles', slug: data['titles.json'][0].slug }] });
  assert.equal(missing.status, 503);
  assert.match(missing.body.error, /PROD_GITHUB_TOKEN is missing/i);
  assert.equal(S.mock.state('main').ref, originalHead, 'no production commit is made without credentials');
});

test('publish requires at least one selected record and caps the selection size', async t => {
  const S = await startStack({
    mockBranches: ['staging'],
    vars: { GITHUB_BRANCH: 'staging', PROD_GITHUB_BRANCH: 'main', PROD_GITHUB_TOKEN: 'test-token' },
  });
  t.after(() => S.stop());
  await S.login();
  const empty = await S.api('publish', { confirm: 'PUBLISH', items: [] });
  assert.equal(empty.status, 400);
  const tooMany = await S.api('publish', {
    confirm: 'PUBLISH',
    items: Array.from({ length: 101 }, (_, i) => ({ type: 'titles', slug: 'qa-post-' + i })),
  });
  assert.equal(tooMany.status, 400);
});
