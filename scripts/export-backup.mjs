#!/usr/bin/env node
// Download a full JSON backup from the deployed admin API before any risky change.
// Usage:
//   ADMIN_PASSWORD=... WORKER_URL=https://dramanest.example.workers.dev node scripts/export-backup.mjs
import fs from 'node:fs';

const url = (process.env.WORKER_URL || '').replace(/\/$/, '');
const password = process.env.ADMIN_PASSWORD;
if (!url || !password) {
  console.error('Set WORKER_URL and ADMIN_PASSWORD.');
  process.exit(2);
}
const login = await fetch(url + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
if (!login.ok) { console.error('Login failed:', login.status, await login.text()); process.exit(1); }
const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
const res = await fetch(url + '/api/export', { headers: { cookie } });
if (!res.ok) { console.error('Export failed:', res.status, await res.text()); process.exit(1); }
const body = await res.text();
const name = `dramanest-backup-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`;
fs.writeFileSync(name, body);
const parsed = JSON.parse(body);
console.log('Saved', name, '· head', parsed.head, '·', Object.keys(parsed.files).map(k => `${k}: ${Array.isArray(parsed.files[k]) ? parsed.files[k].length : 'object'}`).join(', '));
