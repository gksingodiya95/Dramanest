// DramaUpdates admin API — runs on Cloudflare Workers.
// The public site is served from ./dist as static assets; only /api/* reaches this code.
// All GitHub access happens here, server-side: the browser never sees a token.
import { makeRenderer } from './lib/render.mjs';

const DATA = ['site.json', 'titles.json', 'people.json', 'news.json', 'ratings.json', 'drafts.json'];
const TYPES = { titles: 'titles.json', people: 'people.json', news: 'news.json', ratings: 'ratings.json' };
const STATUSES = ['Airing', 'Completed', 'Upcoming'];
const KINDS = ['Drama', 'Movie'];
const MAX_FILES = 40;
const MAX_BODY = 32 * 1024 * 1024;
const SESSION_TTL = 28800; // 8 hours, seconds
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const IMAGE_PATH = /^images\/[a-z0-9][a-z0-9-]{0,110}\.(?:jpg|jpeg|png|webp)$/;
// Deleting every post of a kind has to be typed out, not just clicked.
const CONFIRM_WORD = 'DELETE';
const confirmWordOk = b => String(b && b.confirmText || '').trim() === CONFIRM_WORD;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Image fields per collection, used to keep a save from deleting a photo a post still shows.
const IMG_KEYS = { titles: ['poster', 'thumb', 'gallery'], people: ['photo', 'gallery'], news: ['image', 'gallery', 'bodyBlocks'], ratings: ['image'] };

const enc = new TextEncoder();
const json = (d, s = 200, h = {}) => new Response(JSON.stringify(d), { status: s, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...h } });

/* ---------------- auth ---------------- */
const secretOf = env => env.SESSION_SECRET || env.ADMIN_PASSWORD || '';
async function sign(env, value) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secretOf(env)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(value)));
  return btoa(String.fromCharCode(...raw)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
}
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}
const cookie = (req, name) => {
  const m = (req.headers.get('cookie') || '').match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return m ? m[1] : '';
};
async function authed(req, env) {
  const [exp, sig] = cookie(req, 's').split('.');
  if (!exp || !sig || +exp < Date.now()) return false;
  return same(sig, await sign(env, 'session:' + exp));
}
const attempts = new Map();
function rateLimited(ip) {
  const now = Date.now(), row = attempts.get(ip);
  if (!row || row.reset < now) return false;
  return row.n >= 8;
}
function noteFailure(ip) {
  const now = Date.now(), row = attempts.get(ip);
  if (!row || row.reset < now) attempts.set(ip, { n: 1, reset: now + 15 * 60e3 });
  else row.n++;
  if (attempts.size > 5000) attempts.clear();
}

/* ---------------- github ---------------- */
async function ghAs(env, token, path, body, method, raw) {
  const base = (env.GITHUB_API_BASE || 'https://api.github.com').replace(/\/$/, '');
  const r = await fetch(`${base}/repos/${env.GITHUB_REPO}/${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      authorization: 'Bearer ' + token,
      'user-agent': 'dramaupdates-admin',
      accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
      'content-type': 'application/json',
    },
  });
  if (!r.ok) {
    const detail = await r.text().catch(() => '');
    const e = new Error(r.status === 401 || r.status === 403 || r.status === 404
      ? `GitHub refused the request (${r.status}). Check the token's Contents: Read and write permission for ${env.GITHUB_REPO}.`
      : `GitHub error ${r.status}`);
    e.status = r.status; e.detail = detail.slice(0, 300);
    throw e;
  }
  return raw ? r.text() : r.json();
}
const gh = (env, path, body, method, raw) => ghAs(env, env.GITHUB_TOKEN, path, body, method, raw);
async function headAs(env, token, branch) {
  return (await ghAs(env, token, 'git/ref/heads/' + branch)).object.sha;
}
async function readFileAs(env, token, name, branch, head) {
  return JSON.parse(await ghAs(env, token, `contents/${name}?ref=${head || branch}`, undefined, undefined, true));
}
async function snapshotAs(env, token, branch, head) {
  const files = {};
  for (const f of DATA) {
    try { files[f] = await readFileAs(env, token, f, branch, head); }
    catch (e) { if (e.status !== 404) throw e; files[f] = null; }
  }
  return JSON.stringify({ createdAt: new Date().toISOString(), head, note: 'Automatic production backup before publishing selected content.', files }, null, 2) + '\n';
}
async function commitAs(env, token, branch, head, entries, message) {
  const base = (await ghAs(env, token, 'git/commits/' + head)).tree.sha;
  const tree = await ghAs(env, token, 'git/trees', { base_tree: base, tree: entries });
  const c = await ghAs(env, token, 'git/commits', { message, tree: tree.sha, parents: [head] });
  try { await ghAs(env, token, 'git/refs/heads/' + branch, { sha: c.sha }, 'PATCH'); }
  catch (e) {
    if (e.status === 422) throw Object.assign(new Error('Production main changed during publish. Nothing was deployed; reload and retry.'), { status: 409 });
    throw e;
  }
  return c.sha;
}
const branchOf = env => env.GITHUB_BRANCH || '';
const headOf = async env => (await gh(env, 'git/ref/heads/' + branchOf(env))).object.sha;
async function readFile(env, name, head) {
  return JSON.parse(await gh(env, `contents/${name}?ref=${head || branchOf(env)}`, undefined, undefined, true));
}
async function blob(env, content, encoding) {
  return (await gh(env, 'git/blobs', { content, encoding })).sha;
}
function bytesOf(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ---------------- data rules ---------------- */
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max;
const optStr = (v, max) => v === undefined || v === null || v === '' || (typeof v === 'string' && v.length <= max);
const slugList = v => Array.isArray(v) && v.length <= 40 && v.every(x => typeof x === 'string' && SLUG.test(x));
const strList = (v, max = 40) => Array.isArray(v) && v.length <= max && v.every(x => typeof x === 'string' && x.trim().length > 0 && x.length <= 60);
const imageRef = v => v === '' || v === undefined || v === null || (typeof v === 'string' && (/^https?:\/\//.test(v) || IMAGE_PATH.test(v)));
// DATE above only checks the shape: 2026-02-31 would pass. This checks the calendar too.
const realDate = v => {
  if (typeof v !== 'string' || !DATE.test(v)) return false;
  const y = +v.slice(0, 4);
  if (y < 1900 || y > 2200) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
};
const intBetween = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const numOrEmpty = (v, lo, hi) => v === null || v === undefined || intBetween(v, lo, hi);

// Convert older structured article-body values into the current Article Layout format.
function normalizeLegacyNewsBody(item) {
  if (!item || typeof item !== 'object' || item.bodyBlocks !== undefined || item.body === undefined || typeof item.body === 'string') return item;
  const allowed = new Set(['heading', 'subheading', 'paragraph', 'image', 'spacer']);
  const raw = item.body;
  const candidates = Array.isArray(raw) ? raw : raw && typeof raw === 'object'
    ? (raw.blocks || raw.children || raw.paragraphs || raw.ops || null) : null;
  if (Array.isArray(candidates) && candidates.every(b => b && typeof b === 'object' && allowed.has(b.type))) {
    item.bodyBlocks = candidates.map(b => ({ ...b }));
  } else {
    const extract = value => {
      if (typeof value === 'string') return value;
      if (typeof value === 'number') return String(value);
      if (Array.isArray(value)) return value.map(extract).filter(Boolean).join('\n\n');
      if (value && typeof value === 'object') {
        for (const key of ['text', 'content', 'markdown', 'html', 'value', 'insert', 'paragraphs', 'children', 'ops', 'blocks']) {
          if (value[key] !== undefined) { const out = extract(value[key]); if (out) return out; }
        }
        return JSON.stringify(value);
      }
      return '';
    };
    const text = extract(raw);
    item.bodyBlocks = text ? [{ type: 'paragraph', text }] : [];
  }
  delete item.body;
  return item;
}

function validateItem(type, x, draft = false) {
  if (type === 'news') normalizeLegacyNewsBody(x);
  const errs = [];
  if (!x || typeof x !== 'object') return ['not an object'];
  if (!SLUG.test(x.slug || '')) errs.push('slug must be lowercase letters, numbers and dashes');
  if (!optStr(x.seoTitle, 200)) errs.push('seoTitle too long');
  if (!optStr(x.seoDesc, 320)) errs.push('seoDesc too long');
  if (x.publishAt) {
    if (isNaN(Date.parse(x.publishAt))) errs.push('publishAt must be a date-time');
    if (!draft) errs.push('publishAt is only allowed on drafts');
  }
  if (type === 'titles') {
    if (!str(x.title, 200)) errs.push('title is required');
    if (!KINDS.includes(x.type)) errs.push('type must be Drama or Movie');
    if (!STATUSES.includes(x.status)) errs.push('status must be Airing, Completed or Upcoming');
    if (!str(x.release, 120)) errs.push('release must be non-empty text up to 120 characters');
    if (x.rating !== null && x.rating !== undefined && (typeof x.rating !== 'number' || !Number.isFinite(x.rating) || x.rating < 0 || x.rating > 10)) errs.push('rating must be 0-10 or empty');
    if (!numOrEmpty(x.year, 1800, 2200)) errs.push('year must be a number');
    if (!numOrEmpty(x.episodes, 0, 20000)) errs.push('episodes must be a number');
    if (!numOrEmpty(x.hue, 0, 359)) errs.push('hue must be a number');
    if (!strList(x.genres, 20)) errs.push('genres must be a list of names');
    if (!Array.isArray(x.cast) || x.cast.length > 60 || !x.cast.every(c => c && typeof c.person === 'string' && SLUG.test(c.person) && typeof c.role === 'string' && c.role.length <= 120 && (c.character === undefined || (typeof c.character === 'string' && c.character.length <= 160)) && (c.photo === undefined || imageRef(c.photo)))) errs.push('cast must be a list of actor, role, character and optional photo');
    if (!imageRef(x.poster)) errs.push('poster path is not allowed');
    if (!imageRef(x.thumb)) errs.push('thumb path is not allowed');
    if (x.gallery !== undefined && (!Array.isArray(x.gallery) || x.gallery.length > 12 || !x.gallery.every(imageRef))) errs.push('gallery must be up to 12 images');
    if (!optStr(x.synopsis, 4000)) errs.push('synopsis too long');
    if (!optStr(x.director, 200)) errs.push('director too long');
  }
  if (type === 'people') {
    if (!str(x.name, 120)) errs.push('name is required');
    if (!imageRef(x.photo)) errs.push('photo path is not allowed');
    if (x.born !== undefined && x.born !== null && x.born !== '' && !realDate(x.born)) errs.push('date of birth must be a real date (YYYY-MM-DD)');
    if (x.gallery !== undefined && (!Array.isArray(x.gallery) || x.gallery.length > 12 || !x.gallery.every(imageRef))) errs.push('gallery must be up to 12 images');
    if (!optStr(x.bio, 4000)) errs.push('bio too long');
  }
  if (type === 'ratings') {
    if (!str(x.title, 200)) errs.push('report title is required');
    if (!realDate(x.date)) errs.push('date must be a real date (YYYY-MM-DD)');
    if (typeof x.summary !== 'string' || x.summary.length > 12000) errs.push('summary must be text');
    if (!Array.isArray(x.episodes) || !x.episodes.length || x.episodes.length > 100 || !x.episodes.every(e => e && str(e.drama, 200) && str(e.episode, 80) && optStr(e.nationwide, 40) && optStr(e.seoul, 40) && str(e.nationwide,40) && str(e.seoul,40))) errs.push('episodes need episode, Nationwide and Seoul ratings');
    if (Array.isArray(x.episodes)) {
      const keys = x.episodes.map(e => String(e?.drama || '').trim().toLocaleLowerCase() + '::' + String(e?.episode || '').trim().toLocaleLowerCase());
      if (new Set(keys).size !== keys.length) errs.push('episode ratings contain duplicate drama/episode rows');
    }
    if (!imageRef(x.image)) errs.push('image path is not allowed');
  }
  if (type === 'news') {
    // News fields are optional: blank values are accepted, but supplied values
    // still need to be safe and well-formed. Legacy non-text body is normalized
    // above so old records cannot block an unrelated new post save.
    if (x.title !== undefined && !optStr(x.title, 200)) errs.push('headline must be text');
    if (x.date !== undefined && x.date !== null && x.date !== '' && !realDate(x.date)) errs.push('date must be a real date (YYYY-MM-DD)');
    if (x.body !== undefined && typeof x.body !== 'string') errs.push('body must be text');
    if (x.body !== undefined && typeof x.body === 'string' && x.body.length > 60000) errs.push('body too long');
    if (x.bodyBlocks !== undefined) {
      const blocks = x.bodyBlocks;
      const allowedBlocks = ['heading', 'subheading', 'paragraph', 'image', 'spacer'];
      if (!Array.isArray(blocks) || blocks.length > 200) errs.push('bodyBlocks must be a list of up to 200 article blocks');
      else {
        let textLength = 0;
        for (const block of blocks) {
          if (!block || typeof block !== 'object' || !allowedBlocks.includes(block.type)) {
            errs.push('bodyBlocks contains an unsupported block'); break;
          }
          if (['heading', 'subheading', 'paragraph'].includes(block.type)) {
            if (block.text !== undefined && typeof block.text !== 'string') errs.push('article text blocks must contain text');
            else textLength += (block.text || '').length;
          }
          if (block.type === 'image') {
            if (block.image !== undefined && block.image !== '' && !imageRef(block.image)) errs.push('article image path is not allowed');
            if (!optStr(block.caption, 300)) errs.push('article image caption too long');
          }
          if (block.type === 'spacer' && block.height !== undefined && !intBetween(block.height, 8, 160)) errs.push('article spacing must be between 8 and 160 pixels');
        }
        if (textLength > 60000) errs.push('article text too long');
      }
    }
    if (x.image !== undefined && x.image !== '' && !imageRef(x.image)) errs.push('image path is not allowed');
    if (x.gallery !== undefined && (!Array.isArray(x.gallery) || x.gallery.length > 12 || !x.gallery.every(imageRef))) errs.push('gallery must be up to 12 images');
    if (x.related !== undefined && !slugList(x.related)) errs.push('related must be a list of slugs');
    if (!optStr(x.summary, 400)) errs.push('summary too long');
  }
  if (!optStr(x.category, 60)) errs.push('category too long');
  return errs;
}
function validateList(type, list, draft = false) {
  if (!Array.isArray(list) || list.length > 5000) return ['expected a list of records'];
  const seen = new Set(), out = [];
  for (const item of list) {
    const errs = validateItem(type, item, draft);
    if (seen.has(item?.slug)) errs.push('duplicate slug ' + item.slug);
    else seen.add(item?.slug);
    if (errs.length) out.push(`${item?.slug || item?.title || 'record'}: ${errs.join(', ')}`);
  }
  return out.slice(0, 20);
}
function validateDrafts(d) {
  if (!d || typeof d !== 'object') return ['drafts.json must be an object'];
  const errs = [];
  for (const k of Object.keys(TYPES)) {
    if (!Array.isArray(d[k])) errs.push(`drafts.${k} must be a list`);
    else if (k !== 'news') errs.push(...validateList(k, d[k], true).map(e => 'draft ' + e));
    else if (d[k].length > 5000) errs.push('draft news exceeds 5000 records');
  }
  return errs;
}
function validateSite(s) {
  if (!s || typeof s !== 'object') return ['site.json must be an object'];
  const errs = [];
  if (!str(s.name, 60)) errs.push('site name is required');
  if (!optStr(s.tagline, 200)) errs.push('tagline too long');
  if (typeof s.url !== 'string' || !/^https?:\/\/[^\s]+$/.test(s.url)) errs.push('url must start with https://');
  if (!optStr(s.contactEmail, 120)) errs.push('contact email too long');
  if (s.adsenseClient && !/^ca-pub-\d{10,20}$/.test(s.adsenseClient)) errs.push('adsenseClient must look like ca-pub-0000000000000000');
  if (s.featured && !SLUG.test(s.featured)) errs.push('featured must be a title slug');
  if (typeof s.showAdPlaceholders !== 'boolean') errs.push('showAdPlaceholders must be true or false');
  return errs;
}
function validateFile(path, content) {
  if (IMAGE_PATH.test(path)) {
    return typeof content === 'string' && content.length > 100 && content.length < 4e6 ? [] : ['image data missing or too large (max ~3 MB)'];
  }
  if (!DATA.includes(path)) return ['file not allowed'];
  let d;
  try { d = JSON.parse(content); } catch { return ['invalid JSON']; }
  if (path === 'drafts.json') return validateDrafts(d);
  if (path === 'site.json') return validateSite(d);
  if (path === 'news.json') {
    if (!Array.isArray(d) || d.length > 5000) return ['news.json must be a list of up to 5000 posts'];
    // News fields may be blank, but a supplied publication date must be a real calendar date.
    // Keep this check narrow so legacy News records cannot block unrelated saves.
    const invalidDate = d.find(x => x && typeof x === 'object' && x.date !== undefined && x.date !== null && x.date !== '' && !realDate(x.date));
    return invalidDate ? [`news date must be a real date (YYYY-MM-DD): ${invalidDate.slug || invalidDate.title || 'record'}`] : [];
  }
  return validateList(path.replace('.json', ''), d);
}

/* ---------------- backup + commit ---------------- */
const backupName = () => 'backups/' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
async function snapshot(env, head) {
  const files = {};
  for (const f of DATA) {
    try { files[f] = await readFile(env, f, head); } catch (e) { if (e.status !== 404) throw e; files[f] = null; }
  }
  return JSON.stringify({ createdAt: new Date().toISOString(), head, note: 'Automatic backup taken by the admin panel before a save. Restore with scripts/restore.mjs or POST /api/restore.', files }, null, 2) + '\n';
}
async function pruneBackups(env, head, treeEntries) {
  const keep = Math.max(1, +(env.BACKUP_KEEP || 20));
  let list = [];
  try { list = await gh(env, 'contents/backups?ref=' + head); } catch { return; }
  if (!Array.isArray(list)) return;
  // The backup for this commit is new and not in the listing yet, so keep-1 older ones stay.
  const old = list.filter(f => f.type === 'file').sort((a, b) => b.name.localeCompare(a.name)).slice(Math.max(0, keep - 1));
  for (const f of old) treeEntries.push({ path: f.path, mode: '100644', type: 'blob', sha: null });
}

async function commit(env, head, entries, message) {
  const base = (await gh(env, 'git/commits/' + head)).tree.sha;
  const tree = await gh(env, 'git/trees', { base_tree: base, tree: entries });
  const c = await gh(env, 'git/commits', { message: message || 'Admin panel update', tree: tree.sha, parents: [head] });
  try {
    await gh(env, 'git/refs/heads/' + branchOf(env), { sha: c.sha }, 'PATCH');
  } catch (e) {
    if (e.status === 422) throw Object.assign(new Error('Repository changed elsewhere. Reload the page, then redo your edit.'), { status: 409 });
    throw e;
  }
  return c.sha;
}

/* ---------------- scheduled publishing ---------------- */
export async function publishDue(env) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return { ok: false, reason: 'GitHub is not configured' };
  if (!branchOf(env)) return { ok: false, reason: 'GITHUB_BRANCH is not set' };
  const head = await headOf(env);
  let drafts;
  try { drafts = await readFile(env, 'drafts.json', head); }
  catch (e) { if (e.status === 404) return { ok: true, published: 0, reason: 'no drafts file yet' }; throw e; }
  const now = Date.now(), entries = [], published = [], invalid = [];
  let changed = false;
  for (const [type, file] of Object.entries(TYPES)) {
    const list = Array.isArray(drafts[type]) ? drafts[type] : [];
    const due = list.filter(d => d.publishAt && Date.parse(d.publishAt) <= now);
    if (!due.length) continue;
    const live = await readFile(env, file, head).catch(e => { if (e.status === 404) return []; throw e; });
    const have = new Set(live.map(x => x.slug));
    for (const d of due) {
      const { publishAt, ...item } = d;
      if (have.has(item.slug)) { // already live: drop the duplicate, keep the live record untouched
        drafts[type] = drafts[type].filter(x => x !== d);
        changed = true;
        continue;
      }
      const errs = validateItem(type, item);
      if (errs.length) {
        // Keep it queued: a draft that cannot be published must never vanish from the site's content.
        invalid.push({ type, slug: item.slug, error: errs.join(', ') });
        continue;
      }
      drafts[type] = drafts[type].filter(x => x !== d);
      changed = true;
      live.unshift(item); have.add(item.slug);
      published.push({ type, slug: item.slug });
    }
    entries.push({ path: file, mode: '100644', type: 'blob', content: JSON.stringify(live, null, 2) + '\n' });
  }
  if (!changed) return { ok: true, published: 0, invalid };
  entries.push({ path: 'drafts.json', mode: '100644', type: 'blob', content: JSON.stringify(drafts, null, 2) + '\n' });
  // Publishing writes to the repo like any save, so it is backed up like any save.
  if (env.BACKUP_MODE !== 'off') {
    entries.push({ path: backupName(), mode: '100644', type: 'blob', content: await snapshot(env, head) });
    await pruneBackups(env, head, entries);
  }
  const sha = await commit(env, head, entries, `Scheduled publish (${published.length} item(s))`);
  cache = { at: 0, data: null };
  return { ok: true, published: published.length, items: published, invalid, head: sha };
}

/* ---------------- selected staging -> production publish ---------------- */
async function publishSelected(env, selections) {
  const token = env.PROD_GITHUB_TOKEN;
  const productionBranch = env.PROD_GITHUB_BRANCH || 'main';
  if (!token) throw Object.assign(new Error('Production publishing is not configured: PROD_GITHUB_TOKEN is missing.'), { status: 503 });
  if (!Array.isArray(selections) || !selections.length || selections.length > 100) {
    throw Object.assign(new Error('Select between 1 and 100 posts to publish.'), { status: 400 });
  }
  const allowed = new Set(Object.keys(TYPES));
  const wanted = new Map();
  for (const row of selections) {
    if (!row || !allowed.has(row.type) || !SLUG.test(row.slug || '')) {
      throw Object.assign(new Error('Invalid post selection.'), { status: 400 });
    }
    if (!wanted.has(row.type)) wanted.set(row.type, new Set());
    wanted.get(row.type).add(row.slug);
  }

  const sourceHead = await headOf(env);
  const productionHead = await headAs(env, token, productionBranch);
  const entries = [];
  const productionLists = {};
  const selectedRecords = {};
  for (const [type, slugs] of wanted) {
    const file = TYPES[type];
    const source = await readFile(env, file, sourceHead);
    const target = await readFileAs(env, token, file, productionBranch, productionHead).catch(e => {
      if (e.status === 404) return [];
      throw e;
    });
    if (!Array.isArray(source) || !Array.isArray(target)) throw Object.assign(new Error('A content file is not a valid list: ' + file), { status: 400 });
    const chosen = source.filter(item => slugs.has(item.slug));
    if (chosen.length !== slugs.size) throw Object.assign(new Error('One or more selected posts are missing from the staging live list. Save drafts as Published first.'), { status: 400 });
    const merged = [...target];
    for (const item of chosen) {
      const errs = validateItem(type, item);
      if (errs.length) throw Object.assign(new Error('Cannot publish ' + item.slug + ': ' + errs.join(', ')), { status: 400 });
      const i = merged.findIndex(x => x.slug === item.slug);
      if (i >= 0) merged[i] = item;
      else merged.unshift(item);
    }
    productionLists[type] = merged;
    selectedRecords[type] = chosen;
    entries.push({ path: file, mode: '100644', type: 'blob', content: JSON.stringify(merged, null, 2) + '\n' });
  }

  const people = productionLists.people || await readFileAs(env, token, 'people.json', productionBranch, productionHead).catch(e => { if (e.status === 404) return []; throw e; });
  const titles = productionLists.titles || await readFileAs(env, token, 'titles.json', productionBranch, productionHead).catch(e => { if (e.status === 404) return []; throw e; });
  const peopleSlugs = new Set(people.map(p => p.slug));
  for (const t of titles) for (const cast of (Array.isArray(t.cast) ? t.cast : [])) {
    if (cast?.person && !peopleSlugs.has(cast.person)) throw Object.assign(new Error('Production is missing actor ' + cast.person + '. Publish that actor first.'), { status: 400 });
  }

  // Copy referenced local images from staging only when production does not already have them.
  const imagePaths = new Set();
  for (const [type, records] of Object.entries(selectedRecords)) for (const item of records) {
    for (const key of IMG_KEYS[type] || []) {
      const v = item[key];
      for (const p of (Array.isArray(v) ? v : v ? [v] : [])) { if (typeof p === 'string' && IMAGE_PATH.test(p)) imagePaths.add(p); else if (key === 'bodyBlocks' && p && typeof p.image === 'string' && IMAGE_PATH.test(p.image)) imagePaths.add(p.image); }
    }
  }
  for (const path of imagePaths) {
    try { await ghAs(env, token, 'contents/' + path + '?ref=' + productionHead); continue; }
    catch (e) { if (e.status !== 404) throw e; }
    const src = await gh(env, 'contents/' + path + '?ref=' + sourceHead);
    if (!src.content) throw Object.assign(new Error('Image data is missing in staging: ' + path), { status: 400 });
    entries.push({ path, mode: '100644', type: 'blob', sha: await (async () => {
      const b = await ghAs(env, token, 'git/blobs', { content: src.content.replace(/\s/g, ''), encoding: 'base64' });
      return b.sha;
    })() });
  }

  // Snapshot the live main branch and commit it with the selected updates.
  const backupPath = backupName();
  entries.push({ path: backupPath, mode: '100644', type: 'blob', content: await snapshotAs(env, token, productionBranch, productionHead) });
  const sha = await commitAs(env, token, productionBranch, productionHead, entries, 'Publish selected DramaUpdates posts from staging');
  return { ok: true, branch: productionBranch, head: sha, backup: backupPath, published: Object.entries(selectedRecords).flatMap(([type, list]) => list.map(x => ({ type, slug: x.slug }))) };
}


/* ---------------- explicit staging -> production delete ---------------- */
async function deleteSelectedFromProduction(env, selections) {
  const token = env.PROD_GITHUB_TOKEN;
  const productionBranch = env.PROD_GITHUB_BRANCH || 'main';
  if (!token) throw Object.assign(new Error('Production publishing is not configured: PROD_GITHUB_TOKEN is missing.'), { status: 503 });
  if (!Array.isArray(selections) || !selections.length || selections.length > 100) {
    throw Object.assign(new Error('Select between 1 and 100 posts to delete.'), { status: 400 });
  }
  const allowed = new Set(Object.keys(TYPES));
  const wanted = new Map();
  for (const row of selections) {
    if (!row || !allowed.has(row.type) || !SLUG.test(row.slug || '')) {
      throw Object.assign(new Error('Invalid post selection.'), { status: 400 });
    }
    if (!wanted.has(row.type)) wanted.set(row.type, new Set());
    wanted.get(row.type).add(row.slug);
  }

  const productionHead = await headAs(env, token, productionBranch);
  const entries = [];
  const remainingLists = {};
  const deleted = [];
  for (const [type, slugs] of wanted) {
    const file = TYPES[type];
    const current = await readFileAs(env, token, file, productionBranch, productionHead).catch(e => {
      if (e.status === 404) return [];
      throw e;
    });
    if (!Array.isArray(current)) throw Object.assign(new Error('Production content is not a valid list: ' + file), { status: 400 });
    const found = current.filter(item => slugs.has(item.slug));
    if (found.length !== slugs.size) {
      throw Object.assign(new Error('One or more selected posts were not found on the Main Website. Nothing was deleted.'), { status: 404 });
    }
    const remaining = current.filter(item => !slugs.has(item.slug));
    remainingLists[type] = remaining;
    deleted.push(...found.map(item => ({ type, slug: item.slug })));
    entries.push({ path: file, mode: '100644', type: 'blob', content: JSON.stringify(remaining, null, 2) + '\n' });
  }

  const people = remainingLists.people || await readFileAs(env, token, 'people.json', productionBranch, productionHead).catch(e => { if (e.status === 404) return []; throw e; });
  const titles = remainingLists.titles || await readFileAs(env, token, 'titles.json', productionBranch, productionHead).catch(e => { if (e.status === 404) return []; throw e; });
  const peopleSlugs = new Set(people.map(p => p.slug));
  for (const title of titles) for (const cast of (Array.isArray(title.cast) ? title.cast : [])) {
    if (cast?.person && !peopleSlugs.has(cast.person)) {
      throw Object.assign(new Error('Cannot delete actor ' + cast.person + ': a production drama still references this actor. Remove the cast reference or update that drama first.'), { status: 409 });
    }
  }
  for (const [type, remaining] of Object.entries(remainingLists)) {
    if (!remaining.length) {
      throw Object.assign(new Error('This would delete the entire ' + type + ' collection. Use a separately reviewed full-collection restore/delete process.'), { status: 409 });
    }
  }

  const backupPath = backupName();
  entries.push({ path: backupPath, mode: '100644', type: 'blob', content: await snapshotAs(env, token, productionBranch, productionHead) });
  const sha = await commitAs(env, token, productionBranch, productionHead, entries, 'Delete selected DramaUpdates posts from production');
  return { ok: true, branch: productionBranch, head: sha, backup: backupPath, deleted };
}

/* ---------------- preview ---------------- */
let cache = { at: 0, data: null };
async function siteData(env) {
  if (cache.data && Date.now() - cache.at < 30000) return cache.data;
  const head = await headOf(env);
  const data = { site: await readFile(env, 'site.json', head) };
  for (const f of ['titles', 'people', 'news', 'ratings']) data[f] = await readFile(env, f + '.json', head).catch(e => { if (e.status === 404) return []; throw e; });
  cache = { at: Date.now(), data };
  return data;
}

/* ---------------- production backup restore ---------------- */
async function restoreProduction(env, which, body) {
  const token = env.PROD_GITHUB_TOKEN;
  const productionBranch = env.PROD_GITHUB_BRANCH || 'main';
  if (!token) throw Object.assign(new Error('Production restore is not configured: PROD_GITHUB_TOKEN is missing.'), { status: 503 });
  if (!/^backups\/[0-9TZ.\-]+\.json$/.test(which || '')) throw Object.assign(new Error('Unknown production backup.'), { status: 400 });
  const productionHead = await headAs(env, token, productionBranch);
  let snap;
  try { snap = JSON.parse(await ghAs(env, token, `contents/${which}?ref=${productionHead}`, undefined, undefined, true)); }
  catch (e) { if (e.status === 404) throw Object.assign(new Error('Production backup was not found.'), { status: 404 }); throw e; }
  if (!snap || !snap.files || typeof snap.files !== 'object') throw Object.assign(new Error('Backup file is malformed.'), { status: 400 });
  const entries = [];
  for (const f of ['site.json', 'titles.json', 'people.json', 'news.json', 'ratings.json']) {
    if (!Object.prototype.hasOwnProperty.call(snap.files, f) || snap.files[f] == null) {
      throw Object.assign(new Error('Backup is missing required file: ' + f), { status: 400 });
    }
    const content = JSON.stringify(snap.files[f], null, 2) + '\n';
    const errs = validateFile(f, content);
    if (errs.length) throw Object.assign(new Error(`Backup is not valid (${f}): ${errs.join(', ')}`), { status: 400 });
    entries.push({ path: f, mode: '100644', type: 'blob', content });
  }
  const drafts = snap.files['drafts.json'] ?? { titles: [], people: [], news: [], ratings: [] };
  const draftsContent = JSON.stringify(drafts, null, 2) + '\n';
  const draftErrs = validateFile('drafts.json', draftsContent);
  if (draftErrs.length) throw Object.assign(new Error('Backup is not valid (drafts.json): ' + draftErrs.join(', ')), { status: 400 });
  entries.push({ path: 'drafts.json', mode: '100644', type: 'blob', content: draftsContent });

  const confirmEmpty = Array.isArray(body.confirmEmpty) ? body.confirmEmpty : [];
  if (confirmEmpty.length && !confirmWordOk(body)) {
    throw Object.assign(new Error(`Deleting every post in a collection needs the word ${CONFIRM_WORD}.`), { status: 400, code: 'CONFIRM_TEXT_REQUIRED' });
  }
  for (const f of ['titles.json', 'people.json', 'news.json']) {
    const next = snap.files[f];
    if (!Array.isArray(next) || next.length || confirmEmpty.includes(f)) continue;
    const current = await readFileAs(env, token, f, productionBranch, productionHead).catch(e => { if (e.status === 404) return []; throw e; });
    if (Array.isArray(current) && current.length) {
      throw Object.assign(new Error(`${f} would go from ${current.length} item(s) to none.`), { status: 409, code: 'EMPTY_COLLECTION', file: f, count: current.length });
    }
  }
  // Always snapshot the current production state before replacing it.
  const safetyBackup = backupName();
  entries.push({ path: safetyBackup, mode: '100644', type: 'blob', content: await snapshotAs(env, token, productionBranch, productionHead) });
  const head = await commitAs(env, token, productionBranch, productionHead, entries, 'Restore production from backup ' + which);
  return { ok: true, branch: productionBranch, head, restored: which, safetyBackup };
}

/* ---------------- router ---------------- */
const allowedOrigin = req => {
  const origin = req.headers.get('origin');
  return !origin || origin === new URL(req.url).origin;
};

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(publishDue(env).then(r => console.log('cron publish', JSON.stringify(r))).catch(e => console.error('cron publish failed', e.message)));
  },

  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const route = url.pathname.replace(/^\/api\//, '');

    try {
      if (route === 'health') return json({ ok: true, configured: { password: !!env.ADMIN_PASSWORD, githubToken: !!env.GITHUB_TOKEN, repo: env.GITHUB_REPO || null, branch: branchOf(env) || null }, now: new Date().toISOString() });
      if (!env.ADMIN_PASSWORD || !env.GITHUB_TOKEN) return json({ error: 'Worker secrets are not set (ADMIN_PASSWORD, GITHUB_TOKEN).' }, 500);
      if (!branchOf(env)) return json({ error: 'GITHUB_BRANCH is not set, so there is no branch to read or write. Set it to the branch this site is edited on.' }, 500);

      if (route === 'login' && req.method === 'POST') {
        if (!allowedOrigin(req)) return json({ error: 'Forbidden' }, 403);
        if (rateLimited(req.headers.get('cf-connecting-ip') || 'local')) return json({ error: 'Too many attempts. Wait 15 minutes.' }, 429);
        let body = {};
        try { body = await req.json(); } catch { /* handled below */ }
        const given = await sign(env, String(body.password ?? ''));
        const expected = await sign(env, String(env.ADMIN_PASSWORD));
        if (!same(given, expected)) { noteFailure(req.headers.get('cf-connecting-ip') || 'local'); await new Promise(r => setTimeout(r, 1200)); return json({ error: 'Wrong password' }, 401); }
        const exp = String(Date.now() + SESSION_TTL * 1000);
        const secure = url.protocol === 'https:' ? ' Secure;' : '';
        return json({ ok: true, expiresAt: +exp }, 200, { 'set-cookie': `s=${exp}.${await sign(env, 'session:' + exp)}; HttpOnly;${secure} SameSite=Strict; Path=/api; Max-Age=${SESSION_TTL}` });
      }
      if (route === 'logout' && req.method === 'POST') {
        if (!allowedOrigin(req)) return json({ error: 'Forbidden' }, 403);
        return json({ ok: true }, 200, { 'set-cookie': 's=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0' });
      }

      if (!(await authed(req, env))) return json({ error: 'Please log in' }, 401);
      if (req.method === 'POST' && !allowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

      const head = await headOf(env);

      if (route === 'data') {
        const out = { head, branch: branchOf(env) };
        for (const f of DATA) {
          try { out[f] = await readFile(env, f, head); }
          catch (e) { if (f === 'drafts.json' && e.status === 404) out[f] = { titles: [], people: [], news: [], ratings: [] }; else throw e; }
        }
        return json(out);
      }

      if (route === 'images') {
        const list = await gh(env, 'contents/images?ref=' + head).catch(e => { if (e.status === 404) return []; throw e; });
        return json(Array.isArray(list) ? list.filter(f => f.type === 'file').map(f => ({ path: f.path, size: f.size })) : []);
      }

      if (route === 'export') {
        const files = {};
        for (const f of DATA) files[f] = await readFile(env, f, head).catch(e => { if (e.status === 404) return null; throw e; });
        return new Response(JSON.stringify({ tool: 'dramanest-admin', exportedAt: new Date().toISOString(), head, branch: branchOf(env), files }, null, 2), {
          headers: { 'content-type': 'application/json', 'content-disposition': `attachment; filename="dramanest-backup-${new Date().toISOString().slice(0, 10)}.json"`, 'cache-control': 'no-store' },
        });
      }

      if (route === 'production-backups') {
        if (!env.PROD_GITHUB_TOKEN) return json({ error: 'Production backup access is not configured (PROD_GITHUB_TOKEN).' }, 503);
        const productionBranch = env.PROD_GITHUB_BRANCH || 'main';
        const list = await ghAs(env, env.PROD_GITHUB_TOKEN, 'contents/backups?ref=' + productionBranch).catch(e => { if (e.status === 404) return []; throw e; });
        return json(Array.isArray(list) ? list.filter(f => f.type === 'file' && f.name.endsWith('.json')).map(f => ({ name: f.name, path: f.path, size: f.size })).sort((a, b) => b.name.localeCompare(a.name)) : []);
      }

      if (route === 'backups') {
        const list = await gh(env, 'contents/backups?ref=' + head).catch(e => { if (e.status === 404) return []; throw e; });
        return json(Array.isArray(list) ? list.filter(f => f.type === 'file').map(f => ({ name: f.name, path: f.path, size: f.size })).sort((a, b) => b.name.localeCompare(a.name)) : []);
      }

      if (route === 'preview' && req.method === 'POST') {
        const { type, item } = await req.json();
        if (!TYPES[type] || !item) return json({ error: 'Preview needs a type and an item' }, 400);
        const src = await siteData(env);
        // Copy the lists: a preview must never write its draft back into the shared cache.
        const data = { site: src.site, titles: [...src.titles], people: [...src.people], news: [...src.news], ratings: [...(src.ratings || [])] };
        const safe = { ...item, slug: item.slug || 'preview' };
        for (const k of ['titles', 'people', 'news', 'ratings']) data[k] = data[k].filter(x => x.slug !== safe.slug);
        data[type] = [safe, ...data[type]];
        const R = makeRenderer(data);
        const html = type === 'titles' ? R.titlePage(safe) : type === 'people' ? R.personPage(safe) : type === 'ratings' ? R.ratingPage(safe) : R.newsPage(safe);
        return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
      }

      if (route === 'commit' && req.method === 'POST') {
        const len = +(req.headers.get('content-length') || 0);
        if (len > MAX_BODY) return json({ error: 'Upload too large' }, 413);
        let b;
        try { b = await req.json(); } catch { return json({ error: 'Invalid JSON body' }, 400); }
        if (b.head !== head) return json({ error: 'Repository changed elsewhere. Reload the page, then redo your edit.' }, 409);
        const files = Array.isArray(b.files) ? b.files : [];
        const deletes = Array.isArray(b.deletes) ? b.deletes : [];
        // Normalize legacy structured news bodies before validation and before committing JSON.
        for (const f of files) {
          if (!f || f.delete || typeof f.content !== 'string') continue;
          if (f.path === 'news.json') {
            try { const rows = JSON.parse(f.content); if (Array.isArray(rows)) rows.forEach(normalizeLegacyNewsBody); f.content = JSON.stringify(rows, null, 2) + '\n'; } catch {}
          } else if (f.path === 'drafts.json') {
            try { const drafts = JSON.parse(f.content); if (Array.isArray(drafts.news)) drafts.news.forEach(normalizeLegacyNewsBody); f.content = JSON.stringify(drafts, null, 2) + '\n'; } catch {}
          }
        }
        if (!files.length && !deletes.length) return json({ error: 'Nothing to save' }, 400);
        if (files.length + deletes.length > MAX_FILES) return json({ error: `Too many files in one save (max ${MAX_FILES})` }, 400);
        const problems = [];
        for (const f of files) {
          if (!f || typeof f.path !== 'string') { problems.push('a file has no path'); continue; }
          if (f.delete) { if (!IMAGE_PATH.test(f.path)) problems.push('only images can be deleted, got ' + f.path); continue; }
          problems.push(...validateFile(f.path, f.content).map(e => `${f.path}: ${e}`));
        }
        for (const p of deletes) if (!IMAGE_PATH.test(p)) problems.push('only images can be deleted, got ' + p);
        if (problems.length) return json({ error: 'Not saved: ' + [...new Set(problems)].slice(0, 6).join(' | ') }, 400);

        // A save may never quietly wipe a collection: emptying one has to be asked for.
        const confirmEmpty = Array.isArray(b.confirmEmpty) ? b.confirmEmpty : [];
        if (confirmEmpty.length && !confirmWordOk(b)) {
          return json({
            error: `Deleting every post in a collection needs the word ${CONFIRM_WORD}.`,
            code: 'CONFIRM_TEXT_REQUIRED',
          }, 400);
        }
        for (const f of files) {
          if (!f || f.delete || !DATA.includes(f.path)) continue;
          let next; try { next = JSON.parse(f.content); } catch { continue; }
          if (!Array.isArray(next) || next.length || confirmEmpty.includes(f.path)) continue;
          let current = [];
          try { current = await readFile(env, f.path, head); }
          catch (e) { if (e.status !== 404) throw e; }
          if (Array.isArray(current) && current.length) {
            return json({
              error: `${f.path} would go from ${current.length} item(s) to none.`,
              code: 'EMPTY_COLLECTION', file: f.path, count: current.length,
            }, 409);
          }
        }

        // What the repo will hold after this save (new content where sent, current content otherwise),
        // so a save cannot leave a post pointing at an actor or a photo it just removed.
        const incoming = new Map(files.filter(f => f && !f.delete && DATA.includes(f.path)).map(f => [f.path, f.content]));
        const after = async file => {
          if (incoming.has(file)) { try { return JSON.parse(incoming.get(file)); } catch { return null; } }
          try { return await readFile(env, file, head); }
          catch (e) { if (e.status === 404) return null; throw e; }
        };
        const via = (list, arr) => Array.isArray(arr) ? [...list, ...arr] : list;
        const lists = async file => { const v = await after(file); return Array.isArray(v) ? v : []; };
        const draftsAfter = await after('drafts.json');
        const sets = {
          titles: via(await lists('titles.json'), draftsAfter?.titles),
          people: via(await lists('people.json'), draftsAfter?.people),
          news: via(await lists('news.json'), draftsAfter?.news),
          ratings: via(await lists('ratings.json'), draftsAfter?.ratings),
        };
        const peopleSlugs = new Set(sets.people.filter(p => p && typeof p.slug === 'string').map(p => p.slug));
        const danglingCast = [];
        for (const t of sets.titles) {
          for (const c of (t && Array.isArray(t.cast) ? t.cast : [])) {
            if (c && c.person && !peopleSlugs.has(c.person)) danglingCast.push(`${t.slug || '(no URL name)'} names "${c.person}"`);
          }
        }
        if (danglingCast.length) {
          return json({
            error: 'Not saved: these posts name a cast member who is not in the actors list. Add the actor, or remove them from those posts first: ' + [...new Set(danglingCast)].slice(0, 4).join(' | '),
            code: 'DANGLING_CAST',
          }, 409);
        }
        const removedImages = [...deletes, ...files.filter(f => f && f.delete).map(f => f.path)];
        if (removedImages.length) {
          const users = new Map();
          for (const [type, list] of Object.entries(sets)) {
            for (const it of list) {
              for (const key of IMG_KEYS[type]) {
                const v = it && it[key];
                for (const p of Array.isArray(v) ? v : v ? [v] : []) {
                  const imagePath = key === 'bodyBlocks' ? p?.image : p;
                  if (typeof imagePath !== 'string') continue;
                  if (!users.has(imagePath)) users.set(imagePath, []);
                  users.get(imagePath).push(it.title || it.name || it.slug || 'a post');
                }
              }
            }
          }
          const blocked = removedImages.filter(p => users.has(p));
          if (blocked.length) {
            return json({
              error: `Not saved: ${blocked[0]} is still used by ${users.get(blocked[0]).slice(0, 3).join(', ')}. Remove it from those posts first.`,
              code: 'IMAGE_IN_USE', file: blocked[0],
            }, 400);
          }
        }

        const entries = [...deletes.map(path => ({ path, mode: '100644', type: 'blob', sha: null }))];
        for (const f of files) {
          if (f.delete) { entries.push({ path: f.path, mode: '100644', type: 'blob', sha: null }); continue; }
          if (IMAGE_PATH.test(f.path)) entries.push({ path: f.path, mode: '100644', type: 'blob', sha: await blob(env, f.content, 'base64') });
          else entries.push({ path: f.path, mode: '100644', type: 'blob', content: f.content });
        }
        let backupPath = null;
        if (env.BACKUP_MODE !== 'off') {
          backupPath = backupName();
          entries.push({ path: backupPath, mode: '100644', type: 'blob', content: await snapshot(env, head) });
          await pruneBackups(env, head, entries);
        }
        const sha = await commit(env, head, entries, b.message || 'Admin panel update');
        cache = { at: 0, data: null };
        return json({ ok: true, head: sha, backup: backupPath });
      }

      if (route === 'publish' && req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        if (body.confirm !== 'PUBLISH') return json({ error: 'Type PUBLISH to confirm production publishing.' }, 400);
        const result = await publishSelected(env, body.items);
        return json(result);
      }

      if (route === 'delete-production' && req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        if (body.confirm !== 'DELETE FROM MAIN') return json({ error: 'Type DELETE FROM MAIN to confirm production deletion.' }, 400);
        const result = await deleteSelectedFromProduction(env, body.items);
        return json(result);
      }

      if (route === 'restore-production' && req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        if (body.confirm !== 'RESTORE MAIN') return json({ error: 'Type RESTORE MAIN to confirm production restore.' }, 400);
        const result = await restoreProduction(env, body.path, body);
        return json(result);
      }

      if (route === 'restore' && req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        const which = body.path;
        if (!/^backups\/[0-9TZ.\-]+\.json$/.test(which || '')) return json({ error: 'Unknown backup' }, 400);
        const raw = await gh(env, `contents/${which}?ref=${head}`, undefined, undefined, true);
        const snap = JSON.parse(raw);
        const entries = [];
        for (const f of ['site.json', 'titles.json', 'people.json', 'news.json', 'ratings.json']) {
          const content = JSON.stringify(snap.files?.[f], null, 2) + '\n';
          const errs = validateFile(f, content);
          if (errs.length) return json({ error: `Backup is not valid (${f}): ${errs.join(', ')}` }, 400);
          entries.push({ path: f, mode: '100644', type: 'blob', content });
        }
        const drafts = snap.files?.['drafts.json'] || { titles: [], people: [], news: [], ratings: [] };
        const draftsContent = JSON.stringify(drafts, null, 2) + '\n';
        const draftErrs = validateFile('drafts.json', draftsContent);
        if (draftErrs.length) return json({ error: `Backup is not valid (drafts.json): ${draftErrs.join(', ')}` }, 400);
        entries.push({ path: 'drafts.json', mode: '100644', type: 'blob', content: draftsContent });

        // Restoring an empty collection wipes every post of that kind: ask for it like a save does.
        const confirmEmpty = Array.isArray(body.confirmEmpty) ? body.confirmEmpty : [];
        if (confirmEmpty.length && !confirmWordOk(body)) {
          return json({
            error: `Deleting every post in a collection needs the word ${CONFIRM_WORD}.`,
            code: 'CONFIRM_TEXT_REQUIRED',
          }, 400);
        }
        for (const f of ['titles.json', 'people.json', 'news.json']) {
          const next = snap.files?.[f];
          if (!Array.isArray(next) || next.length || confirmEmpty.includes(f)) continue;
          let current = [];
          try { current = await readFile(env, f, head); }
          catch (e) { if (e.status !== 404) throw e; }
          if (Array.isArray(current) && current.length) {
            return json({
              error: `${f} would go from ${current.length} item(s) to none.`,
              code: 'EMPTY_COLLECTION', file: f, count: current.length,
            }, 409);
          }
        }

        if (env.BACKUP_MODE !== 'off') entries.push({ path: backupName(), mode: '100644', type: 'blob', content: await snapshot(env, head) });
        const sha = await commit(env, head, entries, 'Restore from backup ' + which);
        cache = { at: 0, data: null };
        return json({ ok: true, head: sha, restored: which });
      }

      return json({ error: 'Not found' }, 404);
    } catch (e) {
      const status = e.status && e.status >= 400 && e.status < 600 ? e.status : 502;
      return json({ error: e.message || 'Something went wrong' }, status);
    }
  },
};
