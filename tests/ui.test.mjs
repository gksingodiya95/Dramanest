// Admin UI regression test in a real headless Chrome at phone widths.
// Skipped when Chrome is not installed; the API suite does not need it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { startStack } from './helpers.mjs';
import { commitFiles } from '../admin-core.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));

function chromeBin() {
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { execSync(`command -v ${name}`, { stdio: 'ignore' }); return name; } catch { /* try next */ }
  }
  return null;
}

const BIN = chromeBin();

test('the admin page works at phone widths: no sideways scroll, hidden panels hidden, real button styles', { timeout: 240000 }, async t => {
  if (!BIN) return t.skip('no Chrome in this environment');
  const S = await startStack();
  await S.login();
  let expectedTitleCount;
  {
    const d = (await S.api('data')).body;
    const data = {};
    expectedTitleCount = d['titles.json'].length;
    for (const type of ['titles', 'people', 'news', 'ratings']) data[type] = [...(d['drafts.json']?.[type] || []).map(x => ({ ...x, _draft: true })), ...d[`${type}.json`]];
    assert.equal((await S.api('commit', { head: d.head, files: commitFiles({ head: d.head, site: d['site.json'], data }) })).status, 200, 'a backup exists so the tools tab has a table');
  }
  const port = 9301 + Math.floor(Math.random() * 80);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'chrome-'));
  const chrome = spawn(BIN, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=390,844', 'about:blank'], { stdio: 'ignore' });
  let ws;
  try {
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page'); } catch { /* booting */ }
      if (!target) await sleep(500);
    }
    if (!target) return t.skip('Chrome did not start');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0; const waiting = new Map(); let loaded = null;
    ws.onmessage = ev => {
      const m = JSON.parse(ev.data);
      if (m.id && waiting.has(m.id)) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.reject(new Error(m.error.message)) : w.resolve(m.result); }
      if (m.method === 'Page.loadEventFired' && loaded) loaded();
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; waiting.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
    const evaluate = async expr => {
      const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
      return r.result.value;
    };
    const goto = url => new Promise(async res => { loaded = () => { loaded = null; res(); }; await send('Page.navigate', { url }); });
    await send('Page.enable');
    await send('Runtime.enable');

    for (const [w, h] of [[390, 844], [320, 568]]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true });
      await goto(S.base + '/admin');
      await sleep(600);
      const inApp = await evaluate(`!document.getElementById('appView').hidden`);
      if (!inApp) {
        await evaluate(`(() => { document.getElementById('pw').value = ${JSON.stringify(S.vars.ADMIN_PASSWORD)}; document.getElementById('loginForm').requestSubmit(); return true; })()`);
        let ok = false;
        for (let i = 0; i < 40 && !ok; i++) { await sleep(250); ok = await evaluate(`!document.getElementById('appView').hidden`); }
        assert.ok(ok, 'login works in the browser at ' + w + 'px');
      }
      const app = await evaluate(`(() => {
        const bg = e => getComputedStyle(e).backgroundColor;
        return {
          over: document.documentElement.scrollWidth - window.innerWidth,
          tabs: document.querySelectorAll('#tabs .btn').length,
          rows: document.querySelectorAll('.rowline').length,
          primaryBg: bg(document.getElementById('saveBtn')),
          ghostBg: bg(document.querySelector('.btn-ghost')),
          hiddenImages: document.getElementById('imagesView').offsetHeight,
          hiddenImport: document.getElementById('importView').offsetHeight,
        };
      })()`);
      assert.equal(app.over, 0, 'no sideways scroll at ' + w + 'px');
      assert.equal(app.tabs, 7, 'all seven tabs are present, including Ratings');
      assert.equal(app.rows, expectedTitleCount, 'all titles are listed at ' + w + 'px');
      assert.notEqual(app.primaryBg, app.ghostBg, 'secondary buttons must look different from the primary one');
      assert.equal(app.hiddenImages, 0, 'the Images panel stays hidden on another tab');
      assert.equal(app.hiddenImport, 0, 'the Import panel stays hidden on another tab');

      // The 0–10 editor belongs to a drama/movie record; the separate Ratings tab
      // manages episode-rating reports with Nationwide and Seoul fields.
      await evaluate(`[...document.querySelectorAll('#tabs .btn')].find(b => /Dramas & Movies/.test(b.textContent)).click()`);
      await sleep(150);
      await evaluate(`(() => { const row = [...document.querySelectorAll('.rowline')].find(r => r.querySelector('.r-title')?.textContent.trim() === 'Virtual Love'); if (!row) throw new Error('Virtual Love fixture is missing from the title list'); row.querySelector('button').click(); })()`);
      await sleep(150);
      const titleRating = await evaluate(`[...document.querySelectorAll('#formPane label')].some(l => l.textContent.includes('Rating 0-10'))`);
      assert.ok(titleRating, 'Dramas & Movies editor exposes the editable 0–10 score');
      const premiereFields = await evaluate(`(() => { const labels=[...document.querySelectorAll('#formPane label')]; const p=labels.find(x=>x.textContent.trim()==='Premieres')?.querySelector('input'); const on=labels.find(x=>x.textContent.trim()==='Premieres On')?.querySelector('textarea'); return {type:p?.type, placeholder:p?.placeholder, onTag:on?.tagName, year:labels.find(x=>x.textContent.trim().startsWith('Year'))?.querySelector('input')?.value}; })()`);
      assert.equal(premiereFields.type, 'text', 'Premieres is a manual text field, not a date picker');
      assert.match(premiereFields.placeholder, /January 2027/);
      assert.equal(premiereFields.onTag, 'TEXTAREA', 'Premieres On supports multiple lines');
      assert.equal(premiereFields.year, '2027', 'Year remains a separate field and matches the current Virtual Love fixture');
      await evaluate(`[...document.querySelectorAll('#tabs .btn')].find(b => /^Ratings/.test(b.textContent)).click()`);
      await sleep(150);
      await evaluate(`document.querySelector('.rowline button').click()`);
      await sleep(150);
      const ratings = await evaluate(`(() => ({ active: [...document.querySelectorAll('#tabs .btn')].find(b => /^Ratings/.test(b.textContent)).classList.contains('btn-ghost') === false, reportForm: document.querySelector('#formPane')?.textContent.includes('Episode Ratings') }))()`);
      assert.ok(ratings.active, 'Ratings tab is selected');
      assert.ok(ratings.reportForm, 'Ratings tab exposes the episode ratings report editor');

      await evaluate(`[...document.querySelectorAll('#tabs .btn')].find(b => /Settings/.test(b.textContent)).click()`);
      await sleep(1800);
      const tools = await evaluate(`(() => {
        const t = document.querySelector('#toolsView .table');
        return { over: document.documentElement.scrollWidth - window.innerWidth, table: !!t, tableOverflow: t ? t.scrollWidth - t.clientWidth : null, backups: document.querySelectorAll('#toolsView tbody tr').length };
      })()`);
      assert.equal(tools.over, 0, 'the settings tab does not scroll sideways at ' + w + 'px');
      assert.ok(tools.table, 'the backup list renders at ' + w + 'px');
      assert.ok(tools.tableOverflow <= 0, 'the backup table fits its card at ' + w + 'px');
      assert.ok(tools.backups >= 1);
    }
  } finally {
    try { ws?.close(); } catch { /* ignore */ }
    chrome.kill('SIGKILL');
    await S.stop();
    fs.rmSync(profile, { recursive: true, force: true });
  }
});
