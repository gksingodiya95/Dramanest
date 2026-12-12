// Boots the real Worker (via `wrangler dev`) against the mock GitHub API.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockGitHub } from './mock-github.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sleep = ms => new Promise(r => setTimeout(r, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); });
    s.on('error', reject);
  });
}

export async function startStack({ vars: overrides = {}, files, mockBranches = [] } = {}) {
  const mock = await startMockGitHub({ root: ROOT, files, extraBranches: mockBranches });
  const port = await freePort();
  const vars = {
    ADMIN_PASSWORD: 'test-password-123',
    GITHUB_TOKEN: 'test-token',
    GITHUB_REPO: 'test/dramanest',
    GITHUB_BRANCH: 'main',
    GITHUB_API_BASE: mock.url,
    BACKUP_KEEP: '20',
    ...overrides,
  };
  const devVars = path.join(ROOT, '.dev.vars');
  fs.writeFileSync(devVars, Object.entries(vars).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}=${v}`).join('\n') + '\n');

  const bin = path.join(ROOT, 'node_modules', '.bin', 'wrangler');
  const child = spawn(bin, ['dev', '--port', String(port), '--ip', '127.0.0.1', '--log-level', 'warn', '--test-scheduled'], {
    cwd: ROOT, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false', NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  child.stdout.on('data', d => (log += d));
  child.stderr.on('data', d => (log += d));

  const base = `http://127.0.0.1:${port}`;
  const started = Date.now();
  while (Date.now() - started < 90000) {
    try {
      const r = await fetch(base + '/api/health');
      if (r.ok) break;
    } catch { /* not up yet */ }
    if (child.exitCode !== null) throw new Error('wrangler dev exited:\n' + log.slice(-3000));
    await sleep(500);
  }

  const jar = { cookie: '' };
  const api = async (route, body, init = {}) => {
    const headers = { ...(init.headers || {}) };
    if (jar.cookie) headers.cookie = jar.cookie;
    if (body !== undefined) { headers['content-type'] = 'application/json'; }
    const r = await fetch(base + '/api/' + route, {
      method: body === undefined ? 'GET' : 'POST',
      ...init,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const sc = r.headers.get('set-cookie');
    if (sc) jar.cookie = sc.split(';')[0];
    const type = r.headers.get('content-type') || '';
    const payload = type.includes('json') ? await r.json() : await r.text();
    return { status: r.status, body: payload, headers: r.headers };
  };

  return {
    base, mock, api, jar, vars,
    log: () => log,
    async login(password = vars.ADMIN_PASSWORD) {
      const r = await api('login', { password });
      if (r.status !== 200) throw new Error('login failed: ' + JSON.stringify(r.body));
      return r;
    },
    async stop() {
      child.kill('SIGTERM');
      await sleep(500);
      if (child.exitCode === null) child.kill('SIGKILL');
      await mock.close();
      try { fs.unlinkSync(devVars); } catch { /* ignore */ }
    },
  };
}
