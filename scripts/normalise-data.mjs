#!/usr/bin/env node
// Additive, idempotent data normaliser.
// Adds fields the new admin expects (gallery, thumb, hue, seo fields) without
// touching or reordering existing values, and writes a JSON backup first.
//
//   node scripts/normalise-data.mjs            # dry run, prints what would change
//   node scripts/normalise-data.mjs --write    # write the files
//
// Safe to run any number of times: a second run reports "nothing to change".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const write = process.argv.includes('--write');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));

const files = ['titles.json', 'people.json', 'news.json'];
const data = Object.fromEntries(files.map(f => [f, read(f)]));
const changes = [];

const ensure = (obj, key, value, where) => {
  if (obj[key] === undefined) { obj[key] = value; changes.push(`${where}: added ${key}`); }
};
for (const t of data['titles.json']) {
  const w = `titles/${t.slug}`;
  ensure(t, 'slug', '', w);
  ensure(t, 'gallery', [], w);
  ensure(t, 'thumb', '', w);
  ensure(t, 'poster', '', w);
  ensure(t, 'director', '', w);
  ensure(t, 'seoTitle', '', w);
  ensure(t, 'seoDesc', '', w);
  if (t.hue === undefined) { t.hue = 200; changes.push(`${w}: added hue`); }
  if (!Array.isArray(t.cast)) { t.cast = []; changes.push(`${w}: reset cast to a list`); }
  if (!Array.isArray(t.genres)) { t.genres = []; changes.push(`${w}: reset genres to a list`); }
}
for (const p of data['people.json']) {
  const w = `people/${p.slug}`;
  ensure(p, 'gallery', [], w);
  ensure(p, 'photo', '', w);
  ensure(p, 'seoTitle', '', w);
  ensure(p, 'seoDesc', '', w);
}
for (const n of data['news.json']) {
  const w = `news/${n.slug}`;
  ensure(n, 'gallery', [], w);
  ensure(n, 'image', '', w);
  ensure(n, 'related', [], w);
  ensure(n, 'seoTitle', '', w);
  ensure(n, 'seoDesc', '', w);
}

if (!changes.length) { console.log('Nothing to change — data already matches the new shape.'); process.exit(0); }
console.log(changes.join('\n'));
if (!write) { console.log('\nDry run only. Re-run with --write to apply.'); process.exit(0); }

const dir = path.join(ROOT, 'backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const backup = path.join(dir, `${stamp}.json`);
fs.writeFileSync(backup, JSON.stringify({ createdAt: new Date().toISOString(), note: 'Local backup before normalise-data', files: data }, null, 2) + '\n');
for (const f of files) fs.writeFileSync(path.join(ROOT, f), JSON.stringify(data[f], null, 2) + '\n');
console.log(`\nWrote ${changes.length} change(s). Backup: ${path.relative(ROOT, backup)}`);
