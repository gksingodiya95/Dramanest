#!/usr/bin/env node
// Restore a downloaded backup into the local JSON files (offline restore path).
//   node scripts/restore-local.mjs dramanest-backup-2026-12-11.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2];
if (!file) { console.error('Usage: node scripts/restore-local.mjs <backup.json>'); process.exit(2); }
const snap = JSON.parse(fs.readFileSync(file, 'utf8'));
const files = snap.files || {};
const wanted = ['site.json', 'titles.json', 'people.json', 'news.json', 'drafts.json'];
for (const f of wanted) if (files[f] === undefined) { console.error('Backup has no', f); process.exit(1); }

const dir = path.join(ROOT, 'backups');
fs.mkdirSync(dir, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const safe = { createdAt: new Date().toISOString(), note: 'Local state before restore-local', files: {} };
for (const f of wanted) if (fs.existsSync(path.join(ROOT, f))) safe.files[f] = JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
fs.writeFileSync(path.join(dir, `pre-restore-${stamp}.json`), JSON.stringify(safe, null, 2) + '\n');

for (const f of wanted) fs.writeFileSync(path.join(ROOT, f), JSON.stringify(files[f], null, 2) + '\n');
console.log('Restored', wanted.join(', '), 'from', file);
console.log('Previous state saved in backups/pre-restore-' + stamp + '.json');
