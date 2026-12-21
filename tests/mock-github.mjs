// A tiny in-memory stand-in for GitHub REST, with isolated branch snapshots.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const sha = s => crypto.createHash('sha1').update(s).digest('hex');

export async function startMockGitHub({ root = process.cwd(), branch = 'main', token = 'test-token', files, extraBranches = [] } = {}) {
  const refs = new Map();
  const commits = new Map();
  const trees = new Map();
  const blobs = new Map();
  const requests = [];
  const initial = files || {
    'site.json': fs.readFileSync(path.join(root, 'site.json'), 'utf8'),
    'titles.json': fs.readFileSync(path.join(root, 'titles.json'), 'utf8'),
    'people.json': fs.readFileSync(path.join(root, 'people.json'), 'utf8'),
    'news.json': fs.readFileSync(path.join(root, 'news.json'), 'utf8'),
    'ratings.json': fs.readFileSync(path.join(root, 'ratings.json'), 'utf8'),
    // Tests start from a clean draft collection. The real drafts.json may contain
    // the site's unpublished editorial work; never copy that into the test fixture.
    'drafts.json': JSON.stringify({ titles: [], people: [], ratings: [], news: [] }, null, 2),
    'images/seed.jpg': 'seed-image-bytes',
  };
  const treeOf = m => {
    const id = sha([...m.entries()].sort().map(([k, v]) => k + ':' + v).join('|'));
    trees.set(id, new Map(m));
    return id;
  };
  const commitOf = (treeSha, parents = []) => {
    const id = sha('commit:' + treeSha + ':' + Date.now() + ':' + Math.random());
    commits.set(id, { tree: treeSha, parents, message: '' });
    return id;
  };
  const seed = new Map(Object.entries(initial));
  for (const name of new Set([branch, ...extraBranches])) refs.set(name, commitOf(treeOf(seed)));
  const defaultBranch = branch;
  const allowedTokens = new Set(Array.isArray(token) ? token : [token]);
  const filesForRef = ref => {
    const commitSha = refs.get(ref) || ref;
    const c = commits.get(commitSha);
    return c ? trees.get(c.tree) : null;
  };
  const send = (res, code, body, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type });
    res.end(type === 'application/json' ? JSON.stringify(body) : body);
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const body = await new Promise(r => { let d = ''; req.on('data', c => (d += c)); req.on('end', () => r(d)); });
    requests.push({ method: req.method, path: url.pathname, query: url.search, body });
    if (!allowedTokens.has((req.headers.authorization || '').replace(/^Bearer /, ''))) return send(res, 401, { message: 'Bad credentials' });
    const m = url.pathname.match(/^\/repos\/[^/]+\/[^/]+\/(.*)$/);
    if (!m) return send(res, 404, { message: 'Not found' });
    const rest = m[1];
    try {
      if (rest.startsWith('git/ref/heads/')) {
        const b = rest.slice('git/ref/heads/'.length);
        if (!refs.has(b)) return send(res, 404, { message: 'No ref' });
        return send(res, 200, { ref: 'refs/heads/' + b, object: { sha: refs.get(b) } });
      }
      if (rest.startsWith('git/commit/') || rest.startsWith('git/commits/')) {
        const s = rest.split('/')[2], c = commits.get(s);
        if (!c) return send(res, 404, { message: 'No commit' });
        return send(res, 200, { sha: s, tree: { sha: c.tree }, parents: c.parents.map(p => ({ sha: p })), message: c.message });
      }
      if (rest === 'git/blobs' && req.method === 'POST') {
        const b = JSON.parse(body), id = sha('blob:' + b.content);
        blobs.set(id, { content: b.content, encoding: b.encoding || 'utf-8' });
        return send(res, 201, { sha: id });
      }
      if (rest === 'git/trees' && req.method === 'POST') {
        const b = JSON.parse(body), next = new Map(trees.get(b.base_tree) || []);
        for (const e of b.tree) {
          if (e.sha === null) next.delete(e.path);
          else if (e.content !== undefined) next.set(e.path, e.content);
          else if (e.sha) {
            const blob = blobs.get(e.sha);
            if (!blob) return send(res, 422, { message: 'Unknown blob ' + e.sha });
            next.set(e.path, blob.encoding === 'base64' ? 'base64:' + blob.content : blob.content);
          } else return send(res, 422, { message: 'Bad tree entry' });
        }
        return send(res, 201, { sha: treeOf(next) });
      }
      if (rest === 'git/commits' && req.method === 'POST') {
        const b = JSON.parse(body);
        if (!trees.has(b.tree)) return send(res, 422, { message: 'Bad tree' });
        const id = commitOf(b.tree, b.parents || []);
        commits.set(id, { tree: b.tree, parents: b.parents || [], message: b.message || '' });
        return send(res, 201, { sha: id, tree: { sha: b.tree } });
      }
      if (rest.startsWith('git/refs/heads/') && req.method === 'PATCH') {
        const b = JSON.parse(body), name = rest.slice('git/refs/heads/'.length), c = commits.get(b.sha);
        if (!c) return send(res, 422, { message: 'Object does not exist' });
        if (refs.has(name) && c.parents.length && !c.parents.includes(refs.get(name))) return send(res, 422, { message: 'Update is not a fast forward' });
        refs.set(name, b.sha);
        return send(res, 200, { ref: 'refs/heads/' + name, object: { sha: b.sha } });
      }
      if (rest.startsWith('contents/')) {
        let p = decodeURIComponent(rest.slice('contents/'.length)).split('?')[0];
        const ref = url.searchParams.get('ref') || defaultBranch;
        const current = filesForRef(ref);
        if (!current) return send(res, 404, { message: 'Unknown ref' });
        if (current.has(p)) {
          const v = current.get(p), text = v.startsWith('base64:') ? Buffer.from(v.slice(7), 'base64').toString('utf8') : v;
          if ((req.headers.accept || '').includes('raw')) return send(res, 200, text, 'text/plain');
          return send(res, 200, { path: p, type: 'file', size: text.length, content: Buffer.from(text).toString('base64'), encoding: 'base64' });
        }
        const dir = p.replace(/\/$/, '');
        const kids = [...current.keys()].filter(k => k.startsWith(dir + '/') && !k.slice(dir.length + 1).includes('/'));
        if (kids.length) return send(res, 200, kids.map(k => ({ type: 'file', name: k.slice(dir.length + 1), path: k, size: current.get(k).length })));
        return send(res, 404, { message: 'Not Found' });
      }
      return send(res, 404, { message: 'Not found: ' + rest });
    } catch (e) { return send(res, 500, { message: e.message }); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}`, port, requests, branch: defaultBranch,
    state: (name = defaultBranch) => {
      const commit = refs.get(name), c = commits.get(commit);
      return { files: new Map(c ? trees.get(c.tree) : []), ref: commit };
    },
    json: (name, branchName = defaultBranch) => JSON.parse(filesForRef(branchName).get(name)),
    close: () => new Promise(r => server.close(r)),
  };
}
