// QA + security audit regressions for the admin API (task #2).
// Each test names the audit area it covers and fails on the bug it guards.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import worker from '../worker.js';
import { startStack, ROOT } from './helpers.mjs';
import { commitFiles, blank } from '../admin-core.js';

let S;
const INITIAL_COUNTS = Object.fromEntries(['titles', 'people', 'news'].map(type => [type, JSON.parse(fs.readFileSync(path.join(ROOT, `${type}.json`), 'utf8')).length]));
before(async () => { S = await startStack(); }, { timeout: 150000 });
after(async () => { await S?.stop(); });

const JPEG = Buffer.from(
  'ffd8ffe000104a46494600010101006000600000ffdb004300080606070605080707070909080a0c140d0c0b0b0c1912130f141d1a1f1e1d1a1c1c20242e2720222c231c1c2837292c30313434341f27393d38323c2e333432ffc0000b080001000101011100ffc4001f0000010501010101010100000000000000000102030405060708090a0bffc400b5100002010303020403050504040000017d01020300041105122131410613516107227114328191a1082342b1c11552d1f02433627282090a161718191a25262728292a3435363738393a434445464748494a535455565758595a636465666768696a737475767778797a838485868788898a92939495969798999aa2a3a4a5a6a7a8a9aab2b3b4b5b6b7b8b9bac2c3c4c5c6c7c8c9cad2d3d4d5d6d7d8d9dae1e2e3e4e5e6e7e8e9eaf1f2f3f4f5f6f7f8f9faffda0008010100003f00fbfeffd9',
  'hex',
).toString('base64');

const loggedIn = async () => { if (!S.jar.cookie) await S.login(); };
async function snapshotState() {
  const d = (await S.api('data')).body;
  const data = {};
  for (const type of ['titles', 'people', 'news', 'ratings']) {
    data[type] = [...(d['drafts.json']?.[type] || []).map(x => ({ ...x, _draft: true })), ...d[`${type}.json`]];
  }
  return { head: d.head, site: d['site.json'], data };
}
const commitState = (state, extraFiles = [], deletes = [], extra = {}) =>
  S.api('commit', { head: state.head, files: [...commitFiles(state), ...extraFiles], deletes, ...extra });

/* ---------------- area 4: auth ---------------- */
test('every data route refuses a request without a session', async () => {
  const saved = S.jar.cookie;
  S.jar.cookie = '';
  const routes = [
    ['data'], ['images'], ['export'], ['backups'],
    ['preview', { type: 'titles', item: { slug: 'x' } }],
    ['commit', { head: 'x', files: [] }],
    ['restore', { path: 'backups/2026-01-01T00-00-00-000Z.json' }],
  ];
  for (const [route, body] of routes) {
    const r = await S.api(route, body);
    assert.equal(r.status, 401, route + ' must need a session');
  }
  S.jar.cookie = saved;
});

test('the session cookie is HttpOnly, SameSite=Strict, scoped to /api and lasts 8 hours', async () => {
  const r = await S.login();
  const cookie = r.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/api/);
  assert.match(cookie, /Max-Age=28800/);
  const exp = Number(r.body.expiresAt);
  const eightHours = 8 * 60 * 60 * 1000;
  assert.ok(Math.abs(exp - (Date.now() + eightHours)) < 5000, 'expiry is eight hours away');
});

test('a forged, expired or foreign-signed session cookie is refused', async () => {
  const sign = exp => crypto.createHmac('sha256', S.vars.ADMIN_PASSWORD).update('session:' + exp).digest('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const call = cookie => fetch(S.base + '/api/data', { headers: { cookie } });

  const past = String(Date.now() - 1000);
  assert.equal((await call(`s=${past}.${sign(past)}`)).status, 401, 'expired');

  const future = String(Date.now() + 60 * 60e3);
  assert.equal((await call(`s=${future}.${sign(future).slice(0, 20)}`)).status, 401, 'truncated signature');

  const foreign = crypto.createHmac('sha256', 'some-other-password').update('session:' + future).digest('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  assert.equal((await call(`s=${future}.${foreign}`)).status, 401, 'signed with another key');

  assert.equal((await call(`s=${future}.`)).status, 401, 'missing signature');
});

test('eight wrong passwords lock that IP out, a correct password included', async () => {
  const ip = { 'cf-connecting-ip': '10.9.9.9' };
  for (let i = 0; i < 8; i++) {
    const r = await S.api('login', { password: 'wrong-' + i }, { headers: ip });
    assert.equal(r.status, 401, 'attempt ' + (i + 1));
  }
  const blocked = await S.api('login', { password: S.vars.ADMIN_PASSWORD }, { headers: ip });
  assert.equal(blocked.status, 429);
  const other = await S.api('login', { password: S.vars.ADMIN_PASSWORD }, { headers: { 'cf-connecting-ip': '10.9.9.8' } });
  assert.equal(other.status, 200, 'another IP is not affected');
});

test('a cross-site logout is refused and a same-site one clears the cookie', async () => {
  const evil = await fetch(S.base + '/api/logout', { method: 'POST', headers: { origin: 'https://evil.example' } });
  assert.equal(evil.status, 403);
  const ok = await fetch(S.base + '/api/logout', { method: 'POST', headers: { origin: S.base } });
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('set-cookie') || '', /Max-Age=0/);
});

test('no secret comes back in any API response', async () => {
  await loggedIn();
  const bodies = [];
  const health = await fetch(S.base + '/api/health');
  bodies.push(await health.text());
  const login = await fetch(S.base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: S.vars.ADMIN_PASSWORD }) });
  bodies.push(await login.text());
  for (const [route, body] of [['data'], ['images'], ['backups'], ['export'], ['commit', { head: 'nope', files: [] }], ['restore', { path: 'backups/nope.json' }]]) {
    const r = await S.api(route, body);
    bodies.push(JSON.stringify(r.body));
  }
  const page = fs.readFileSync(path.join(ROOT, 'admin.html'), 'utf8');
  bodies.push(page);
  for (const text of bodies) {
    assert.ok(!text.includes(S.vars.ADMIN_PASSWORD), 'the admin password must never be echoed');
    assert.ok(!text.includes(S.vars.GITHUB_TOKEN), 'the GitHub token must never be echoed');
  }
});

/* ---------------- area 8: GitHub targeting ---------------- */
test('every write goes to the configured branch; no branch is created and nothing is merged', async () => {
  await loggedIn();
  const state = await snapshotState();
  state.data.titles[0].rating = 7.7;
  assert.equal((await commitState(state)).status, 200);
  const writes = S.mock.requests.filter(r => r.method !== 'GET');
  assert.ok(writes.length > 0, 'the save did reach the mock');
  for (const r of writes) {
    if (r.path.includes('/git/refs/')) {
      assert.equal(r.method, 'PATCH', 'refs are only fast-forwarded, never created');
      assert.ok(r.path.endsWith('/git/refs/heads/' + S.vars.GITHUB_BRANCH), 'only the configured branch is written: ' + r.path);
    }
    assert.ok(!/merge/i.test(r.path), 'no merge endpoint is called: ' + r.path);
  }
  const created = S.mock.requests.filter(r => r.method === 'POST' && /\/git\/refs$/.test(r.path));
  assert.equal(created.length, 0, 'no branch is created');
});

test('without GITHUB_BRANCH the Worker refuses to read or write instead of falling back to main', async () => {
  const env = { ADMIN_PASSWORD: 'p', GITHUB_TOKEN: 't', GITHUB_REPO: 'x/y' }; // no GITHUB_BRANCH
  const health = await worker.fetch(new Request('https://admin.test/api/health'), env);
  const h = await health.json();
  assert.equal(h.configured.branch, null, 'health never claims a fallback branch');
  const data = await worker.fetch(new Request('https://admin.test/api/data'), env);
  assert.equal(data.status, 500);
  assert.match((await data.json()).error, /GITHUB_BRANCH is not set/);
});

/* ---------------- area 1: CRUD and references ---------------- */
test('an actor can be added and deleted while nothing points at them', async () => {
  await loggedIn();
  const start = await snapshotState();
  const extra = { ...blank('people'), slug: 'qa-temp-actor', name: 'QA Temp Actor' };
  start.data.people.push(extra);
  const added = await commitState(start);
  assert.equal(added.status, 200, JSON.stringify(added.body));
  assert.equal(S.mock.json('people.json').length, INITIAL_COUNTS.people + 1);

  const withActor = await snapshotState();
  withActor.data.people = withActor.data.people.filter(p => p.slug !== 'qa-temp-actor');
  const removed = await commitState(withActor);
  assert.equal(removed.status, 200, JSON.stringify(removed.body));
  assert.equal(S.mock.json('people.json').length, INITIAL_COUNTS.people);
});

test('deleting an actor who is still in a cast is refused and nothing changes', async () => {
  await loggedIn();
  const state = await snapshotState();
  const used = state.data.people[0].slug;
  state.data.titles[0].cast = [{ person: used, role: 'QA reference' }];
  const before = S.mock.state().ref;
  state.data.people = state.data.people.filter(p => p.slug !== used);
  const r = await commitState(state);
  assert.equal(r.status, 409);
  assert.equal(r.body.code, 'DANGLING_CAST');
  assert.match(r.body.error, new RegExp(used));
  assert.equal(S.mock.state().ref, before, 'a refused save writes nothing');
  assert.equal(S.mock.json('people.json').length, INITIAL_COUNTS.people);
});

/* ---------------- area 2: images ---------------- */
test('an unused photo can be uploaded and deleted', async () => {
  await loggedIn();
  const state = await snapshotState();
  const img = 'images/qa-unused-shot.jpg';
  assert.equal((await commitState(state, [{ path: img, content: JPEG }])).status, 200);
  assert.ok(S.mock.state().files.has(img), 'photo is in the repo');

  const withImg = await snapshotState();
  const del = await S.api('commit', { head: withImg.head, files: commitFiles(withImg), deletes: [img] });
  assert.equal(del.status, 200, JSON.stringify(del.body));
  assert.equal(S.mock.state().files.has(img), false, 'photo is gone');
});

test('deleting a photo a post still shows is refused', async () => {
  await loggedIn();
  const state = await snapshotState();
  const used = state.data.news.find(n => typeof n.image === 'string' && n.image.startsWith('images/'))?.image;
  assert.ok(used, 'a news post has an uploaded image');
  const before = S.mock.state().ref;
  const r = await S.api('commit', { head: state.head, files: commitFiles(state), deletes: [used] });
  assert.equal(r.status, 400);
  assert.equal(r.body.code, 'IMAGE_IN_USE');
  assert.match(r.body.error, /still used by/);
  assert.equal(S.mock.state().ref, before);
  assert.ok(S.mock.json('news.json').some(n => n.image === used), 'the reference survives');
});

test('only images under images/ can be deleted, and data files are never deletable', async () => {
  await loggedIn();
  const state = await snapshotState();
  for (const path of ['titles.json', 'worker.js', 'images/../titles.json', 'images/UPPER.jpg']) {
    const r = await S.api('commit', { head: state.head, files: [], deletes: [path] });
    assert.equal(r.status, 400, path + ' must be refused');
    assert.match(r.body.error, /only images can be deleted|file not allowed/);
  }
});

/* ---------------- area 5: backups ---------------- */
test('a save writes a backup of the state it is about to replace', async () => {
  await loggedIn();
  const state = await snapshotState();
  const before = (await S.api('backups')).body.length;
  const previousRating = state.data.titles[0].rating;
  state.data.titles[0].rating = 8.3;
  const r = await commitState(state);
  assert.equal(r.status, 200);
  const list = (await S.api('backups')).body;
  assert.equal(list.length, before + 1);
  const snap = JSON.parse(S.mock.state().files.get(r.body.backup));
  assert.equal(snap.files['titles.json'].length, INITIAL_COUNTS.titles);
  assert.equal(snap.files['titles.json'][0].rating, previousRating, 'the backup holds the content that was replaced, not the new content');
  assert.ok(snap.head, 'the backup names the head it was taken from');
});

/* ---------------- area 7: the empty-collection guard, restore path ---------------- */
test('restoring a backup that would empty a collection needs the same confirmation as a save', async () => {
  await loggedIn();
  const state = await snapshotState();

  // 1: empty the titles, confirmed (this backup holds the original titles)
  const emptied = await S.api('commit', { head: state.head, files: commitFiles(state).map(f => (f.path === 'titles.json' ? { ...f, content: '[]\n' } : f)), confirmEmpty: ['titles.json'], confirmText: 'DELETE' });
  assert.equal(emptied.status, 200);
  // 2: a second save while empty takes a backup that itself contains no titles
  const emptyState = await snapshotState();
  assert.equal(emptyState.data.titles.length, 0);
  const second = await S.api('commit', { head: emptyState.head, files: commitFiles(emptyState) });
  assert.equal(second.status, 200);
  // 3: put the posts back, so the repo no longer has an empty collection
  const restored = await S.api('restore', { path: (await S.api('backups')).body.at(-1).path });
  assert.equal(restored.status, 200);
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles);

  // now the empty backup is refused, and only goes through when confirmed
  const emptyBackup = second.body.backup;
  const refused = await S.api('restore', { path: emptyBackup });
  assert.equal(refused.status, 409);
  assert.equal(refused.body.code, 'EMPTY_COLLECTION');
  assert.equal(refused.body.file, 'titles.json');
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles, 'a refused restore writes nothing');

  const barePath = await S.api('restore', { path: emptyBackup, confirmEmpty: ['titles.json'] });
  assert.equal(barePath.status, 400, 'naming the file without the word must be refused');
  assert.equal(barePath.body.code, 'CONFIRM_TEXT_REQUIRED');
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles, 'a refused restore writes nothing');

  const confirmed = await S.api('restore', { path: emptyBackup, confirmEmpty: ['titles.json'], confirmText: 'DELETE' });
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(S.mock.json('titles.json').length, 0);

  const back = await S.api('restore', { path: (await S.api('backups')).body.at(-1).path });
  assert.equal(back.status, 200);
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles, 'the original posts are back');
});

/* ---------------- area 3: scheduled publishing ---------------- */
test('the cron publishes a due draft once, and takes a backup before it writes', async () => {
  await loggedIn();
  const state = await snapshotState();
  const draft = { ...state.data.titles[0], slug: 'qa-scheduled-once', title: 'QA Scheduled Once', publishAt: new Date(Date.now() - 60000).toISOString() };
  const drafts = JSON.parse(S.mock.state().files.get('drafts.json'));
  drafts.titles.push(draft);
  const files = commitFiles(state).map(f => (f.path === 'drafts.json' ? { ...f, content: JSON.stringify(drafts, null, 2) + '\n' } : f));
  assert.equal((await S.api('commit', { head: state.head, files })).status, 200);

  const before = (await S.api('backups')).body.length;
  await fetch(S.base + '/__scheduled?cron=*/15+*+*+*+*');
  await new Promise(r => setTimeout(r, 900));
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles + 1, 'the due draft is live');
  assert.equal(S.mock.json('titles.json').filter(t => t.slug === 'qa-scheduled-once').length, 1);
  assert.equal(S.mock.json('drafts.json').titles.some(t => t.slug === 'qa-scheduled-once'), false, 'it left the queue');
  const after = (await S.api('backups')).body.length;
  assert.equal(after, before + 1, 'the publish was backed up first');

  await fetch(S.base + '/__scheduled?cron=*/15+*+*+*+*');
  await new Promise(r => setTimeout(r, 500));
  assert.equal(S.mock.json('titles.json').filter(t => t.slug === 'qa-scheduled-once').length, 1, 'never published twice');
  assert.equal((await S.api('backups')).body.length, after, 'a no-op cron run writes no backup');

  const back = await S.api('restore', { path: (await S.api('backups')).body.at(-1).path });
  assert.equal(back.status, 200);
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles, 'fixture restored for the remaining tests');
});

test('an unpublished draft is not in the public build', async () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'dist', 'drafts.json')), false);
  const home = fs.readFileSync(path.join(ROOT, 'dist', 'index.html'), 'utf8');
  assert.doesNotMatch(home, /qa-scheduled-once|QA Scheduled Once/);
});

/* ---------------- area 3/4: preview isolation ---------------- */
test('a preview never leaks into the next preview', async () => {
  await loggedIn();
  const d = (await S.api('data')).body;
  const base = d['titles.json'][0];
  const first = await S.api('preview', { type: 'titles', item: { ...base, slug: 'qa-leak-a', title: 'QA Leak Marker A' } });
  assert.equal(first.status, 200);
  const second = await S.api('preview', { type: 'titles', item: { ...base, slug: 'qa-leak-b', title: 'QA Leak Marker B' } });
  assert.equal(second.status, 200);
  assert.match(second.body, /QA Leak Marker B/);
  assert.doesNotMatch(second.body, /QA Leak Marker A/, 'the previous preview must not still be in the site data');
});

/* ---------------- area 1/4: data that would be injected unescaped ---------------- */
test('numeric fields are validated and release date accepts free-form text', async () => {
  await loggedIn();
  const cases = [
    ['year', '<img src=x onerror=alert(1)>', /year must be a number/],
    ['episodes', 'sixteen', /episodes must be a number/],
    ['hue', '0;background:url(x)', /hue must be a number/],
  ];
  for (const [key, value, msg] of cases) {
    const state = await snapshotState();
    const before = S.mock.state().ref;
    state.data.titles[0][key] = value;
    const r = await commitState(state);
    assert.equal(r.status, 400, key + ' must be refused');
    assert.match(r.body.error, msg);
    assert.equal(S.mock.state().ref, before, 'nothing written for ' + key);
  }
  const releaseText = await snapshotState();
  releaseText.data.titles[0].release = 'January 2027 ✨ / जनवरी 2027';
  const originalYear = releaseText.data.titles[0].year;
  assert.equal((await commitState(releaseText)).status, 200, 'free-form bilingual release text is accepted');
  const savedRelease = await S.api('data');
  assert.equal(savedRelease.body['titles.json'][0].release, 'January 2027 ✨ / जनवरी 2027');
  assert.equal(savedRelease.body['titles.json'][0].year, originalYear, 'Year is not auto-changed by Release date text');
  const news = await snapshotState();
  news.data.news[0].date = '2026-02-31';
  assert.equal((await commitState(news)).status, 400);
  const person = await snapshotState();
  person.data.people[0].born = '2026-02-31';
  assert.equal((await commitState(person)).status, 400);
});

/* ---------------- area 7: partial payloads ---------------- */
test('a save that leaves a data file out does not touch it', async () => {
  await loggedIn();
  const state = await snapshotState();
  const only = commitFiles(state).filter(f => f.path === 'people.json');
  const r = await S.api('commit', { head: state.head, files: only });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(S.mock.json('titles.json').length, INITIAL_COUNTS.titles, 'titles are untouched');
  assert.equal(S.mock.json('people.json').length, INITIAL_COUNTS.people);
});

/* ---------------- final: the fixture is back at its original counts ---------------- */
test('the fixture ends at its original title, people and news counts', async () => {
  await loggedIn();
  const d = (await S.api('data')).body;
  assert.equal(d['titles.json'].length, INITIAL_COUNTS.titles);
  assert.equal(d['people.json'].length, INITIAL_COUNTS.people);
  assert.equal(d['news.json'].length, INITIAL_COUNTS.news);
  assert.deepEqual(d['drafts.json'], { titles: [], people: [], news: [], ratings: [] });
});
