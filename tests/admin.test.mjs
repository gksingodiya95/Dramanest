// End-to-end tests for the admin API: real Worker (wrangler dev) + mock GitHub.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import XLSX from 'xlsx';
import { startStack, ROOT } from './helpers.mjs';
import { normaliseRows, commitFiles } from '../admin-core.js';

let S;
const INITIAL_COUNTS = Object.fromEntries(['titles', 'people', 'news'].map(type => [type, JSON.parse(fs.readFileSync(path.join(ROOT, `${type}.json`), 'utf8')).length]));
const JPEG = 'data:image/jpeg;base64,' + Buffer.from(
  'ffd8ffe000104a46494600010101006000600000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbfeffd9',
  'hex',
).toString('base64');

before(async () => { S = await startStack(); }, { timeout: 150000 });
after(async () => { await S?.stop(); });

const loggedIn = async () => { if (!S.jar.cookie) await S.login(); };

function readWorkbook(file) {
  const wb = /\.csv$/i.test(file) ? XLSX.read(fs.readFileSync(file, 'utf8'), { type: 'string' }) : XLSX.read(fs.readFileSync(file), { cellDates: true });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
}
async function snapshotState() {
  const d = (await S.api('data')).body;
  const data = {};
  for (const type of ['titles', 'people', 'news']) {
    data[type] = [
      ...(d['drafts.json']?.[type] || []).map(x => ({ ...x, _draft: true })),
      ...d[`${type}.json`],
    ];
  }
  return { head: d.head, site: d['site.json'], data };
}
const commitState = (state, extraFiles = [], deletes = []) =>
  S.api('commit', { head: state.head, files: [...commitFiles(state), ...extraFiles], deletes });

test('health works without a session and reports configuration', async () => {
  const r = await S.api('health');
  assert.equal(r.status, 200);
  assert.equal(r.body.configured.password, true);
  assert.equal(r.body.configured.githubToken, true);
  assert.equal(r.body.configured.branch, 'main');
});

test('login rejects a wrong password and accepts the right one with an HttpOnly cookie', async () => {
  const bad = await S.api('login', { password: 'nope' });
  assert.equal(bad.status, 401);
  const ok = await S.login();
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.doesNotMatch(cookie, /Secure/, 'local http testing must work');
});

test('logged-out requests are refused', async () => {
  const saved = S.jar.cookie;
  S.jar.cookie = '';
  const r = await S.api('data');
  assert.equal(r.status, 401);
  S.jar.cookie = saved;
});

test('/api/data returns every data file plus the commit head', async () => {
  await loggedIn();
  const r = await S.api('data');
  assert.equal(r.status, 200);
  assert.equal(r.body['titles.json'].length, INITIAL_COUNTS.titles);
  assert.equal(r.body['news.json'].length, INITIAL_COUNTS.news);
  assert.deepEqual(r.body['drafts.json'], { titles: [], people: [], news: [] });
  assert.match(r.body.head, /^[0-9a-f]{40}$/);
});

test('preview renders the real page template, including cast names from people.json', async () => {
  await loggedIn();
  const d = (await S.api('data')).body;
  const item = { ...d['titles.json'][0], title: 'Preview Headline Check', slug: 'preview-headline-check', rating: 9.1, castDetails: [], cast: [{ person: d['people.json'][0].slug, role: 'Lead' }] };
  const r = await S.api('preview', { type: 'titles', item });
  assert.equal(r.status, 200);
  assert.match(r.body, /Preview Headline Check/);
  assert.match(r.body, /assets\/style\.css/);
  assert.match(r.body, /9\.1/, 'rating is rendered');
  assert.match(r.body, /class="cast"/);\n  assert.match(r.body, new RegExp(d['people.json'][0].name.replace(/[.*+?^${}()|[\\]\\]/g, '\\\\assert.match(r.body, /class="cast"/);')));
});

test('a save with an impossible rating is rejected and nothing is written', async () => {
  await loggedIn();
  const before = S.mock.state().ref;
  const state = await snapshotState();
  state.data.titles[0].rating = 44;
  const r = await commitState(state);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /rating/i);
  assert.equal(S.mock.state().ref, before, 'repo must not move on a rejected save');
});

test('a save based on an old head is refused with 409', async () => {
  await loggedIn();
  const state = await snapshotState();
  const r = await S.api('commit', { head: 'a'.repeat(40), files: commitFiles(state) });
  assert.equal(r.status, 409);
});

test('cross-site POSTs are refused', async () => {
  await loggedIn();
  const r = await S.api('commit', { head: 'x', files: [] }, { headers: { origin: 'https://evil.example' } });
  assert.equal(r.status, 403);
});

test('CSV + XLSX + JSON imports are saved, as drafts and as live posts', async () => {
  await loggedIn();
  const state = await snapshotState();
  const existing = state.data.titles.map(t => t.slug);\n  const actorSlug = state.data.people[0].slug;

  const csvText = [
    'title,slug,type,country,status,release,year,episodes,genres,cast,rating',
    'Winter Letters,winter-letters,Drama,KR,Upcoming,2027-02-14,2027,12,"Romance, Drama",`${actorSlug}: Lead`,8.4',
    'Spring Signal,spring-signal,Drama,KR,Upcoming,2027-03-01,2027,8,Romance,`${actorSlug}: Friend`,8.1',
    'Bad Rating,bad-rating,Drama,KR,Upcoming,2027-04-01,2027,8,Drama,,44',
  ].join('\n');
  const csvBook = XLSX.read(csvText, { type: 'string' });
  const csvRows = XLSX.utils.sheet_to_json(csvBook.Sheets[csvBook.SheetNames[0]], { defval: '', raw: true });
  const csv = normaliseRows('titles', csvRows, existing);

  const sheet = XLSX.utils.aoa_to_sheet([
    ['title','slug','type','country','status','release','year','episodes','genres','cast','rating'],
    ['Paper Moon','paper-moon','Drama','KR','Completed',new Date('2026-12-01T00:00:00Z'),2026,12,'Romance',`${actorSlug}: Lead`,8.2],
    ['Night Ferry','night-ferry','Movie','KR','Completed',new Date('2026-11-01T00:00:00Z'),2026,1,'Thriller',`${actorSlug}: Guest`,7.9],
    ['', 'missing-title','Drama','KR','Upcoming',new Date('2027-01-01T00:00:00Z'),2027,8,'Drama','',8],
  ]);
  const xlsxRows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
  const xlsx = normaliseRows('titles', xlsxRows, [...existing, ...csv.items.map(i => i.slug)]);
  const newsRows = [
    { title: 'Winter Letters Confirms February Premiere', date: '2027-01-10', category: 'News', summary: 'Premiere details announced', related: 'winter-letters', body: 'First paragraph.\n\nSecond paragraph.' },
    { title: 'Spring Signal Releases New Poster', date: '2027-01-11', category: 'News', summary: 'A new poster is out', related: 'spring-signal', body: 'Poster details.' },
  ];
  const news = normaliseRows('news', newsRows, []);

  assert.equal(csv.items.length, 2);
  assert.equal(xlsx.items.length, 2);
  assert.equal(news.items.length, 2);

  const imagePath = 'images/titles-winter-letters-1.jpg';
  const [winter, ...rest] = csv.items;
  winter.poster = imagePath;
  delete winter._draft; // publish one CSV row now
  const drafts = [...rest, ...xlsx.items];
  news.items.forEach(n => delete n._draft);

  state.data.titles = [winter, ...drafts, ...state.data.titles];
  state.data.news = [...news.items, ...state.data.news];

  const r = await commitState(state, [{ path: imagePath, content: JPEG.split(',')[1] }]);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.match(r.body.backup, /^backups\/.+\.json$/);

  const repo = S.mock;
  assert.equal(repo.json('titles.json').length, INITIAL_COUNTS.titles + 1, 'the original titles plus the one published CSV row');
  assert.ok(repo.json('titles.json').some(t => t.slug === 'winter-letters' && t.poster === imagePath));
  assert.equal(repo.json('drafts.json').titles.length, 3, 'one CSV row and two XLSX rows stay drafts');
  assert.equal(repo.json('news.json').length, INITIAL_COUNTS.news + 2);
  assert.equal(repo.json('news.json')[0].slug, 'winter-letters-confirms-february-premiere');
  assert.ok(repo.state().files.has(imagePath), 'image blob is in the tree');
  assert.ok(repo.state().files.has(r.body.backup), 'a backup was written before the write');

  const imgs = await S.api('images');
  assert.ok(imgs.body.some(i => i.path === imagePath));
});

test('a scheduled draft is published by the cron, and its duplicate is not written twice', async () => {
  await loggedIn();
  const state = await snapshotState();
  const draft = state.data.titles.find(t => t._draft);
  assert.ok(draft, 'a draft from the import step is still there');
  draft.publishAt = new Date(Date.now() - 60000).toISOString();
  const before = S.mock.json('titles.json').length;
  const r = await commitState(state);
  assert.equal(r.status, 200, JSON.stringify(r.body));

  const cron = await fetch(S.base + '/__scheduled?cron=*/15+*+*+*+*');
  assert.equal(cron.status, 200);
  await new Promise(r => setTimeout(r, 800));

  assert.equal(S.mock.json('titles.json').length, before + 1, 'due draft became live');
  assert.ok(!S.mock.json('drafts.json').titles.some(t => t.slug === draft.slug), 'published draft left the queue');

  // second run must be a no-op (idempotent)
  await fetch(S.base + '/__scheduled?cron=*/15+*+*+*+*');
  await new Promise(r => setTimeout(r, 500));
  assert.equal(S.mock.json('titles.json').length, before + 1, 'cron is idempotent');
});

test('export, backup list and restore bring the content back', async () => {
  await loggedIn();
  const grown = S.mock.json('titles.json').length;

  const exported = await S.api('export');
  assert.equal(exported.status, 200);
  assert.equal(exported.body.files['titles.json'].length, grown);
  assert.ok(exported.body.files['site.json'].name);

  const list = await S.api('backups');
  assert.equal(list.status, 200);
  assert.ok(list.body.length >= 2, 'one backup per save so far');
  const oldest = list.body[list.body.length - 1];

  const r = await S.api('restore', { path: oldest.path });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles, 'restored to the original title count');
  assert.equal(S.mock.json('drafts.json').titles.length, 0);
});

test('a save that duplicates a URL name is rejected', async () => {
  await loggedIn();
  const state = await snapshotState();
  const first = state.data.titles[0];
  state.data.titles.push({ ...first, title: 'Copy of ' + first.title });
  const r = await commitState(state);
  assert.equal(r.status, 400);
  assert.match(r.body.error, /duplicate slug/i);
});

test('emptying a collection needs the word DELETE, for saves and for restores', async () => {
  await loggedIn();
  const state = await snapshotState();
  assert.ok(state.data.titles.length > 0, 'fixture needs at least one post');
  const files = commitFiles(state).map(f => (f.path === 'titles.json' ? { ...f, content: '[]\n' } : f));

  // one accidental tap: refused, nothing written
  const tap = await S.api('commit', { head: state.head, files });
  assert.equal(tap.status, 409);
  assert.equal(tap.body.code, 'EMPTY_COLLECTION');
  assert.equal(tap.body.file, 'titles.json');
  assert.equal(tap.body.count, state.data.titles.length);
  assert.equal((await snapshotState()).head, state.head, 'a refused save must write nothing');

  // naming the file is not enough, the word has to be typed
  const wrongWord = await S.api('commit', { head: state.head, files, confirmEmpty: ['titles.json'], confirmText: 'yes' });
  assert.equal(wrongWord.status, 400);
  assert.equal(wrongWord.body.code, 'CONFIRM_TEXT_REQUIRED');
  assert.equal((await snapshotState()).head, state.head, 'a refused save must write nothing');

  const confirmed = await S.api('commit', { head: state.head, files, confirmEmpty: ['titles.json'], confirmText: 'DELETE' });
  assert.equal(confirmed.status, 200);
  assert.equal((await snapshotState()).data.titles.length, 0);

  // the next save writes a backup of the empty state, which restore must not apply silently
  const empty = await snapshotState();
  const small = await S.api('commit', {
    head: empty.head,
    files: [{ path: 'site.json', content: JSON.stringify({ ...empty.site, tagline: 'QA tagline' }, null, 2) + '\n' }],
  });
  assert.equal(small.status, 200);
  const emptyBackup = small.body.backup;
  assert.match(emptyBackup, /^backups\/.+\.json$/, 'the save must have written a backup');

  const putBack = await S.api('commit', {
    head: small.body.head, files: commitFiles(state), confirmEmpty: ['titles.json'], confirmText: 'DELETE',
  });
  assert.equal(putBack.status, 200);
  assert.equal((await snapshotState()).data.titles.length, state.data.titles.length);

  // restoring that empty backup is guarded exactly like a save
  const restorePlain = await S.api('restore', { path: emptyBackup });
  assert.equal(restorePlain.status, 409);
  assert.equal(restorePlain.body.code, 'EMPTY_COLLECTION');
  const restoreWrong = await S.api('restore', { path: emptyBackup, confirmEmpty: ['titles.json'], confirmText: 'delete please' });
  assert.equal(restoreWrong.status, 400);
  assert.equal(restoreWrong.body.code, 'CONFIRM_TEXT_REQUIRED');
  assert.equal((await snapshotState()).data.titles.length, state.data.titles.length, 'a refused restore must change nothing');

  const restoreOk = await S.api('restore', { path: emptyBackup, confirmEmpty: ['titles.json'], confirmText: 'DELETE' });
  assert.equal(restoreOk.status, 200);
  assert.equal((await snapshotState()).data.titles.length, 0);

  // leave the fixture as it was found
  const back = await S.api('commit', {
    head: restoreOk.body.head, files: commitFiles(state), confirmEmpty: ['titles.json'], confirmText: 'DELETE',
  });
  assert.equal(back.status, 200);
  const end = await snapshotState();
  assert.equal(end.data.titles.length, state.data.titles.length);
  assert.equal(end.data.people.length, state.data.people.length);
  assert.equal(end.data.news.length, state.data.news.length);
});

test('the admin page never stores a GitHub token', async () => {
  const html = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  assert.doesNotMatch(html, /github_pat_/);
  assert.doesNotMatch(html, /api\.github\.com/);
  assert.doesNotMatch(html, /localStorage\.setItem/);
  assert.doesNotMatch(html, /Authorization/);
});

test('public build output is untouched by the admin work', async () => {
  const dist = path.join(ROOT, 'dist');
  assert.ok(fs.existsSync(path.join(dist, 'index.html')));
  const home = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
  assert.match(home, /Dramaupdates/);
  assert.doesNotMatch(home, /admin panel/i);
  assert.equal(fs.existsSync(path.join(dist, 'drafts.json')), false, 'drafts are never published');
});
