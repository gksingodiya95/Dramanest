// Import tests: real CSV, real XLSX and real JSON go through the same code the admin uses.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import XLSX from 'xlsx';
import { normaliseRows, commitFiles, csvTemplate, validateItem, split } from '../admin-core.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const existing = ['moonlight-over-hanok-street'];

function readWorkbook(file) {
  const wb = /\.csv$/i.test(file) ? XLSX.read(fs.readFileSync(file, 'utf8'), { type: 'string' }) : XLSX.read(fs.readFileSync(file), { cellDates: true });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
}

test('CSV import: two rows ready, the out-of-range rating is rejected', () => {
  const csv = [
    'title,slug,type,country,status,release,year,episodes,genres,cast,rating',
    'Winter Letters,winter-letters,Drama,KR,Upcoming,2027-02-14,2027,12,"Romance, Drama","han-seo-yun: Lead",8.4',
    'Spring Signal,spring-signal,Drama,KR,Upcoming,2027-03-01,2027,8,Romance,"han-seo-yun: Friend",8.1',
    'Bad Rating,bad-rating,Drama,KR,Upcoming,2027-04-01,2027,8,Drama,,44',
  ].join('\n');
  const rows = readWorkbook2(csv);
  assert.equal(rows.length, 3);
  const { items, errors, skipped } = normaliseRows('titles', rows, existing);
  assert.equal(items.length, 2);
  assert.equal(skipped, 1);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /rating/i);

  const winter = items.find(i => i.slug === 'winter-letters');
  assert.equal(winter.title, 'Winter Letters');
  assert.equal(winter.release, '2027-02-14');
  assert.equal(winter.year, 2027);
  assert.deepEqual(winter.genres, ['Romance', 'Drama']);
  assert.deepEqual(winter.cast[0], { person: 'han-seo-yun', role: 'Lead' });
  assert.equal(winter._draft, true, 'imports arrive as drafts');
  assert.equal(validateItem('titles', winter).length, 0);
});

test('XLSX import: Excel dates and numbers are converted', () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ['title','slug','type','country','status','release','year','episodes','genres','cast','rating'],
    ['Paper Moon','paper-moon','Drama','KR','Completed',new Date('2026-12-01T00:00:00Z'),2026,12,'Romance','han-seo-yun: Lead',8.2],
    ['Night Ferry','night-ferry','Movie','KR','Completed',new Date('2026-11-01T00:00:00Z'),2026,1,'Thriller','han-seo-yun: Guest',7.9],
    ['', 'missing-title','Drama','KR','Upcoming',new Date('2027-01-01T00:00:00Z'),2027,8,'Drama','',8],
  ]);
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
  assert.equal(rows.length, 3);
  const { items, errors } = normaliseRows('titles', rows, existing);
  assert.equal(items.length, 2);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /title is required/i);

  const moon = items.find(i => i.slug === 'paper-moon');
  assert.equal(moon.release, '2026-12-01', 'Excel date cell becomes YYYY-MM-DD');
  assert.equal(moon.rating, 8.2);
  assert.equal(moon.episodes, 12);
  assert.equal(items.find(i => i.slug === 'night-ferry').type, 'Movie');
});

test('JSON import: news rows keep multi-paragraph bodies', () => {
  const rows = [
    { title: 'Winter Letters Confirms February Premiere', date: '2027-01-10', category: 'News', summary: 'Premiere details announced', related: 'winter-letters', body: 'First paragraph.\n\nSecond paragraph.' },
    { title: 'Spring Signal Releases New Poster', date: '2027-01-11', category: 'News', summary: 'A new poster is out', related: 'spring-signal', body: 'Poster details.' },
  ];
  const { items, errors } = normaliseRows('news', rows, []);
  assert.equal(errors.length, 0);
  assert.equal(items.length, 2);
  const first = items[0];
  assert.equal(first.slug, 'winter-letters-confirms-february-premiere');
  assert.deepEqual(first.related, ['winter-letters']);
  assert.equal(first.body.split('\n\n').length, 2);
  assert.equal(validateItem('news', first).length, 0);
});

test('a row whose URL name already exists is rejected instead of overwriting', () => {
  const rows = [{ title: 'Moonlight Over Hanok Street', release: '2026-01-01', status: 'Airing', type: 'Drama', genres: 'Romance' }];
  const { items, errors } = normaliseRows('titles', rows, existing);
  assert.equal(items.length, 0);
  assert.match(errors[0], /already exists/);
});

test('commit payload splits published and draft records, and strips editor-only keys', () => {
  const state = {
    site: { name: 'Dramaupdates', tagline: 'x', url: 'https://dramaupdates.com', contactEmail: 'a@b.c', adsenseClient: '', showAdPlaceholders: true, featured: '' },
    data: {
      titles: [
        { slug: 'live-one', title: 'Live One', type: 'Drama', country: 'KR', status: 'Airing', release: '2026-01-01', year: 2026, episodes: 1, genres: [], cast: [], _lock: true },
        { slug: 'draft-one', title: 'Draft One', type: 'Drama', country: 'KR', status: 'Upcoming', release: '2027-01-01', year: 2027, episodes: 1, genres: [], cast: [], _draft: true, publishAt: '2027-01-01T00:00:00.000Z', _new: true },
      ],
      people: [], news: [],
    },
  };
  const files = commitFiles(state);
  const byPath = Object.fromEntries(files.map(f => [f.path, f.content]));
  const live = JSON.parse(byPath['titles.json']);
  const drafts = JSON.parse(byPath['drafts.json']);
  assert.equal(live.length, 1);
  assert.equal(live[0].slug, 'live-one');
  assert.equal('_lock' in live[0], false, 'internal keys are never written');
  assert.equal(drafts.titles.length, 1);
  assert.equal(drafts.titles[0].publishAt, '2027-01-01T00:00:00.000Z');
  assert.equal('_new' in drafts.titles[0], false);
  assert.ok(byPath['site.json'].includes('Dramaupdates'));
  const { files: onlyLive } = split(state.data);
  assert.equal(onlyLive['titles.json'].length, 1, 'drafts never reach the public JSON');
});

test('CSV template is a valid one-row CSV for each type', () => {
  for (const type of ['titles', 'people', 'news']) {
    const csv = csvTemplate(type);
    const rows = readWorkbook2(csv);
    assert.equal(rows.length, 1, type + ' template should have one example row');
    const { items } = normaliseRows(type, rows, []);
    assert.equal(items.length, 1, type + ' template row must survive validation');
  }
});

function readWorkbook2(csv) {
  const wb = XLSX.read(csv, { type: 'string' });
  return XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: true });
}

test('a row with an impossible calendar date is rejected instead of saved as 31 February', () => {
  const { items, errors } = normaliseRows('titles', [{ title: 'Bad Date', release: '2026-02-31', status: 'Airing', type: 'Drama', genres: 'Drama' }], []);
  assert.equal(items.length, 0);
  assert.match(errors[0], /not a valid calendar date/i);
  const people = normaliseRows('people', [{ name: 'Bad Born', born: '2026-02-31' }], []);
  assert.equal(people.items.length, 0);
  assert.match(people.errors[0], /date of birth/i);
});
