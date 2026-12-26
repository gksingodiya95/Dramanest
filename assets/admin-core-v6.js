// Shared admin logic: field definitions, slug rules, import normalisation and the
// exact JSON shape written to the repo. No DOM access, so tests can import it in Node.

export const TYPES = {
  titles: {
    file: 'titles.json', label: 'title', photo: 'poster', noun: 'drama or movie',
    fields: [
      { key: 'title', label: 'Title (English)', kind: 'text', required: true, wide: true },
      { key: 'native', label: 'Native title', kind: 'text' },
      { key: 'alternativeTitle', label: 'Alternative title', kind: 'text' },
      { key: 'type', label: 'Type', kind: 'sel', options: ['Drama', 'Movie'] },
      { key: 'country', label: 'Country', kind: 'text' },
      { key: 'status', label: 'Status', kind: 'sel', options: ['Airing', 'Completed', 'Upcoming'] },
      { key: 'upcomingCategory', label: 'Upcoming category', kind: 'sel', options: ['K-Drama', 'C-Drama', 'Others'], wide: true },
      { key: 'release', label: 'Premieres', kind: 'text', required: true, wide: true, placeholder: 'e.g. January 2027 / TBA' },
      { key: 'premieresOn', label: 'Premieres On', kind: 'textarea', wide: true, placeholder: 'Enter platform, channel or premiere details. Add line breaks as needed.' },
      { key: 'year', label: 'Year', kind: 'num' },
      { key: 'episodes', label: 'Episodes (1 for a movie)', kind: 'num' },
      { key: 'duration', label: 'Duration', kind: 'text', placeholder: 'e.g. 1 hour 40 minutes / 40 minutes' },
      { key: 'network', label: 'Original Network', kind: 'text', placeholder: 'Original TV channel / network' },
      { key: 'screenwriter', label: 'Screenwriter', kind: 'text', wide: true },
      { key: 'rating', label: 'Rating 0-10 (empty = TBA)', kind: 'num' },
      { key: 'director', label: 'Director', kind: 'text' },
      { key: 'genres', label: 'Genres (comma separated)', kind: 'list' },
      { key: 'watch', label: 'Where to watch', kind: 'text' },
      { key: 'cast', label: 'Cast: one per line, actor-slug: Role', kind: 'cast', wide: true },
      { key: 'synopsis', label: 'Synopsis (your own words)', kind: 'textarea', wide: true },
      { key: 'slug', label: 'URL name', kind: 'text' },
    ],
  },
  people: {
    file: 'people.json', label: 'name', photo: 'photo', noun: 'actor',
    fields: [
      { key: 'name', label: 'Name', kind: 'text', required: true, wide: true },
      { key: 'native', label: 'Original name', kind: 'text' },
      { key: 'job', label: 'Job', kind: 'text' },
      { key: 'country', label: 'Country', kind: 'text' },
      { key: 'born', label: 'Date of birth', kind: 'date' },
      { key: 'bio', label: 'Short biography (your own words)', kind: 'textarea', wide: true },
      { key: 'slug', label: 'URL name', kind: 'text' },
    ],
  },
  ratings: {
    file: 'ratings.json', label: 'title', photo: 'image', noun: 'ratings report',
    fields: [
      { key: 'title', label: 'Report title', kind: 'text', required: true, wide: true },
      { key: 'date', label: 'Date', kind: 'date', required: true },
      { key: 'summary', label: 'Ratings report paragraph', kind: 'textarea', wide: true },
      { key: 'slug', label: 'URL name', kind: 'text' },
    ],
  },
  news: {
    file: 'news.json', label: 'title', photo: 'image', noun: 'news post',
    fields: [
      { key: 'title', label: 'Headline', kind: 'text', required: true, wide: true },
      { key: 'date', label: 'Date', kind: 'date', required: true },
      { key: 'category', label: 'Category', kind: 'text' },
      { key: 'summary', label: 'One-line summary', kind: 'text', wide: true },
      { key: 'related', label: 'Related title slugs (comma separated)', kind: 'list' },
      { key: 'body', label: 'Full story (blank line between paragraphs)', kind: 'textarea', wide: true },
      { key: 'slug', label: 'URL name', kind: 'text' },
    ],
  },
};

const SEO = [
  { key: 'seoTitle', label: 'SEO title (optional)', kind: 'text' },
  { key: 'seoDesc', label: 'SEO description (optional)', kind: 'text', wide: true },
];

export const fieldsFor = type => [...TYPES[type].fields, ...SEO];

export const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 79);
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
export const today = () => new Date().toISOString().slice(0, 10);

export function blank(type) {
  const t = today();
  return {
    titles: { slug: '', title: '', native: '', alternativeTitle: '', type: 'Drama', country: 'South Korea', status: 'Upcoming', upcomingCategory: 'K-Drama', release: t, premieresOn: '', year: +t.slice(0, 4), episodes: 16, duration: '', network: '', screenwriter: '', rating: null, director: '', genres: [], watch: '', cast: [], synopsis: '', poster: '', gallery: [], thumb: '', hue: Math.floor(Math.random() * 360) },
    people: { slug: '', name: '', native: '', job: 'Actor', country: 'South Korea', born: '', bio: '', photo: '', gallery: [] },
    news: { slug: '', title: '', date: t, category: 'News', summary: '', related: [], body: '', image: '', gallery: [] },
    ratings: { slug: '', title: '', date: t, summary: '', episodes: [{ drama: '', episode: 'Episode 1', nationwide: '', seoul: '' }], image: '' },
  }[type];
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const IMAGE = /^(https?:\/\/|images\/[a-z0-9][a-z0-9-]{0,110}\.(?:jpg|jpeg|png|webp)$)/;

/** YYYY-MM-DD that really exists on the calendar (2026-02-31 does not). */
export function realDate(v) {
  if (typeof v !== 'string' || !DATE.test(v)) return false;
  const y = +v.slice(0, 4);
  if (y < 1900 || y > 2200) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === v;
}

// Convert older structured article-body values into the current Article Layout format.
export function normalizeLegacyNewsBody(item) {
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

/** Problems that block a save. The Worker re-checks everything; this is for instant feedback. */
export function validateItem(type, x) {
  if (type === 'news') normalizeLegacyNewsBody(x);
  const errs = [];
  if (!SLUG.test(x.slug || '')) errs.push('URL name must be lowercase letters, numbers and dashes');
  if (type === 'titles') {
    if (!String(x.title || '').trim()) errs.push('title is required');
    if (!String(x.release || '').trim()) errs.push('release date text is required');
    if (!TYPES.titles.fields.find(f => f.key === 'status').options.includes(x.status)) errs.push('status must be Airing, Completed or Upcoming');
    if (x.rating !== null && x.rating !== '' && (typeof x.rating !== 'number' || x.rating < 0 || x.rating > 10)) errs.push('rating must be between 0 and 10');
    if (!Array.isArray(x.genres)) errs.push('genres must be a list');
    if (!Array.isArray(x.cast) || x.cast.some(c => !SLUG.test(c.person || ''))) errs.push('cast needs actor-slug: Role');
    if (x.poster && !IMAGE.test(x.poster)) errs.push('poster path is not allowed');
  }
  if (type === 'people') {
    if (!String(x.name || '').trim()) errs.push('name is required');
    if (x.photo && !IMAGE.test(x.photo)) errs.push('photo path is not allowed');
  }
  if (type === 'ratings') {
    if (!String(x.title || '').trim()) errs.push('report title is required');
    if (!realDate(x.date || '')) errs.push('date must be a real date');
    if (typeof x.summary !== 'string') errs.push('report paragraph must be text');
    if (Array.isArray(x.episodes)) {
      const episodeKeys = x.episodes.map(e => `${String(e?.drama || '').trim().toLocaleLowerCase()}::${String(e?.episode || '').trim().toLocaleLowerCase()}`);
      if (new Set(episodeKeys).size !== episodeKeys.length) errs.push('episode ratings contain duplicate drama/episode rows');
    }
    if (!Array.isArray(x.episodes) || !x.episodes.length || x.episodes.some(e => !e || !String(e.drama || '').trim() || !String(e.episode || '').trim() || !String(e.nationwide ?? '').trim() || !String(e.seoul ?? '').trim())) errs.push('each episode needs episode number, nationwide and Seoul ratings');
    if (x.image && !IMAGE.test(x.image)) errs.push('image path is not allowed');
  }
  if (type === 'news') {
    if (!String(x.title || '').trim()) errs.push('headline is required');
    if (!realDate(x.date || '')) errs.push('date must be a real date');
    // New Article Layout editor saves bodyBlocks; legacy posts may still use body.
    if (x.bodyBlocks !== undefined) {
      const blocks = x.bodyBlocks;
      const allowedBlocks = ['heading', 'subheading', 'paragraph', 'image', 'spacer'];
      if (!Array.isArray(blocks) || blocks.length > 200) errs.push('article layout must contain up to 200 blocks');
      else {
        let textLength = 0;
        for (const block of blocks) {
          if (!block || typeof block !== 'object' || !allowedBlocks.includes(block.type)) {
            errs.push('article layout contains an unsupported block'); break;
          }
          if (['heading', 'subheading', 'paragraph'].includes(block.type)) {
            if (typeof block.text !== 'string') errs.push('article text blocks must contain text');
            else textLength += block.text.length;
          }
          if (block.type === 'image' && block.image && !IMAGE.test(block.image)) errs.push('article image path is not allowed');
          if (block.type === 'image' && typeof (block.caption || '') !== 'string') errs.push('article image caption must be text');
          if (block.type === 'spacer' && block.height !== undefined && (!Number.isInteger(block.height) || block.height < 8 || block.height > 160)) errs.push('article spacing must be between 8 and 160 pixels');
        }
        if (textLength > 60000) errs.push('article text is too long');
      }
    } else if (x.body !== undefined && typeof x.body !== 'string') errs.push('body must be text');
    if (x.image && !IMAGE.test(x.image)) errs.push('image path is not allowed');
  }
  if (x.born !== undefined && x.born !== null && x.born !== '' && !realDate(x.born)) errs.push('date of birth must be a real date');
  if (x.publishAt && isNaN(Date.parse(x.publishAt))) errs.push('schedule date is not valid');
  if (x.publishAt && !x._draft) errs.push('schedule is only for drafts');
  return errs;
}

export const isDraft = x => !!x._draft;
export const internal = ({ _draft, _lock, _new, ...rest }) => rest;

/** published vs draft lists, ready for the repo */
export function split(data) {
  const out = { files: {}, drafts: {} };
  for (const [type, meta] of Object.entries(TYPES)) {
    const list = data[type] || [];
    out.files[meta.file] = list.filter(x => !isDraft(x)).map(internal);
    out.drafts[type] = list.filter(isDraft).map(x => {
      const clean = internal(x);
      if (!clean.publishAt) delete clean.publishAt;
      return clean;
    });
  }
  return out;
}

export function commitFiles(state) {
  const { files, drafts } = split(state.data);
  files['drafts.json'] = JSON.stringify(drafts, null, 2) + '\n';
  files['site.json'] = JSON.stringify(state.site, null, 2) + '\n';
  return Object.entries(files).map(([path, content]) => ({ path, content: typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n' }));
}

/* ---------------- imports ---------------- */
const ALIASES = {
  title: ['title', 'name', 'headline', 'naam', 'drama', 'movie'],
  name: ['name', 'title', 'actor', 'actress', 'naam'],
  body: ['body', 'story', 'content', 'article', 'text', 'khabar'],
  summary: ['summary', 'excerpt', 'lede', 'description'],
  release: ['release', 'release date', 'released', 'air date', 'date'],
  date: ['date', 'published', 'published at', 'day'],
  genres: ['genres', 'genre', 'categories'],
  related: ['related', 'related titles', 'titles'],
  cast: ['cast', 'actors', 'starring'],
  rating: ['rating', 'score', 'stars'],
  episodes: ['episodes', 'eps', 'episode count'],
  year: ['year', 'release year'],
  slug: ['slug', 'url', 'url name', 'permalink'],
  native: ['native', 'original', 'original title', 'original name'],
  alternativeTitle: ['alternative title', 'alternate title', 'other title'],
  country: ['country', 'origin'],
  network: ['network', 'channel', 'ott', 'streaming'],
  watch: ['watch', 'where to watch', 'platform'],
  director: ['director', 'directed by'],
  synopsis: ['synopsis', 'plot', 'story', 'description'],
  job: ['job', 'role', 'profession'],
  born: ['born', 'birthday', 'date of birth', 'dob'],
  bio: ['bio', 'biography', 'about'],
  category: ['category', 'section', 'type'],
  seoTitle: ['seo title', 'seotitle', 'meta title'],
  seoDesc: ['seo description', 'seodesc', 'meta description'],
  publishAt: ['publish at', 'publishat', 'schedule', 'scheduled'],
};

/** Excel stores dates as days since 1899-12-30; SheetJS may hand back a Date or a number. */
export function toISODate(v) {
  if (v instanceof Date && !isNaN(v)) {
    const d = new Date(v.getTime() + Math.round(v.getTimezoneOffset() * 60000));
    return d.toISOString().slice(0, 10);
  }
  if (typeof v === 'number' && v > 0 && v < 80000) {
    return new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000).toISOString().slice(0, 10);
  }
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) { const d0 = s.slice(0, 10); return realDate(d0) ? d0 : ''; }
  const dmy = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (dmy) { const iso = `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`; return realDate(iso) ? iso : ''; }
  const d = new Date(s);
  return isNaN(d) ? '' : d.toISOString().slice(0, 10);
}

const norm = s => String(s ?? '').toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const listOf = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean)
  : String(v ?? '').split(/[,;|]/).map(x => x.trim()).filter(Boolean);

export function mapHeader(key, type) {
  const k = norm(key);
  const fields = fieldsFor(type);
  const direct = fields.find(f => norm(f.key) === k || norm(f.label) === k);
  if (direct) return direct.key;
  for (const f of fields) if ((ALIASES[f.key] || []).includes(k)) return f.key;
  return null;
}

/**
 * Turn imported rows (array of header->value objects) into ready items.
 * Returns { items, errors, skipped } — nothing is added to the site here.
 */
export function normaliseRows(type, rows, existingSlugs = []) {
  if (!Array.isArray(rows)) return { items: [], errors: ['The file must contain a list of rows.'], skipped: 0 };
  const fields = fieldsFor(type), seen = new Set(existingSlugs.map(String));
  const items = [], errors = [];
  rows.forEach((row, i) => {
    if (!row || typeof row !== 'object') { errors.push(`Row ${i + 2}: not a row of data`); return; }
    const item = blank(type), problems = [];
    const byHeader = {};
    for (const [header, value] of Object.entries(row)) {
      const key = mapHeader(header, type);
      if (key) byHeader[key] = value;
    }
    for (const f of fields) {
      if (!(f.key in byHeader)) continue;
      const raw = byHeader[f.key];
      if (raw === undefined || raw === null || String(raw).trim() === '') continue;
      switch (f.kind) {
        case 'num': {
          const n = Number(String(raw).replace(/[^0-9.,-]/g, '').replace(',', '.'));
          if (isNaN(n)) { problems.push(`${f.label} is not a number`); break; }
          item[f.key] = n; break;
        }
        case 'date': {
          const d = toISODate(raw);
          if (!d) { problems.push(`${f.label} is not a date`); break; }
          item[f.key] = d; break;
        }
        case 'text': {
          if (type === 'titles' && f.key === 'release') {
            const value = String(raw).trim();
            if (raw instanceof Date || typeof raw === 'number' || /^\d{4}-\d{2}-\d{2}/.test(value) || /^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/.test(value)) {
              const d = toISODate(raw);
              if (!d) { problems.push(`${f.label} is not a valid calendar date`); break; }
              item[f.key] = d;
            } else item[f.key] = value;
          } else item[f.key] = String(raw).trim();
          break;
        }
        case 'sel': {
          const v = String(raw).trim();
          const hit = f.options.find(o => norm(o) === norm(v));
          if (!hit) { problems.push(`${f.label} must be ${f.options.join(' / ')}`); break; }
          item[f.key] = hit; break;
        }
        case 'list':
          item[f.key] = listOf(raw); break;
        case 'cast': {
          const parts = Array.isArray(raw) ? raw : String(raw).split(/[;\n]/);
          item[f.key] = parts.map(p => String(p).trim()).filter(Boolean).map(p => {
            const [person, ...role] = p.split(':');
            return { person: slugify(person), role: (role.join(':') || 'Support').trim() };
          }).filter(c => c.person);
          break;
        }
        default:
          item[f.key] = String(raw).trim();
      }
    }
    if (byHeader.publishAt) {
      const d = new Date(byHeader.publishAt);
      if (!isNaN(d)) { item.publishAt = d.toISOString(); item._draft = true; }
    }
    item.slug = slugify(byHeader.slug || item[TYPES[type].label]);
    const errs = problems.length ? [...problems, ...validateItem(type, item)] : validateItem(type, item);
    if (!item[TYPES[type].label]) errs.unshift(`${TYPES[type].label} is empty`);
    if (seen.has(item.slug)) errs.push('a post with this URL name already exists');
    if (errs.length) { errors.push(`Row ${i + 2}: ${[...new Set(errs)].join(', ')}`); return; }
    seen.add(item.slug);
    items.push({ ...item, _draft: true, _new: true });
  });
  return { items, errors, skipped: rows.length - items.length };
}

export function csvTemplate(type) {
  const cols = fieldsFor(type).map(f => f.key).filter(k => k !== 'slug' || true);
  const sample = {
    titles: { title: 'Example Drama', native: '', type: 'Drama', country: 'South Korea', status: 'Upcoming', release: 'January 2027', year: '2027', episodes: '16', network: 'tvN', rating: '', director: '', genres: 'Romance, Comedy', watch: 'Netflix', cast: 'han-seo-yun: Lead; park-ji-hoon: Second lead', synopsis: 'One or two sentences in your own words.', seoTitle: '', seoDesc: '', slug: '' },
    people: { name: 'Example Actor', native: '', job: 'Actor', country: 'South Korea', born: '1995-04-12', bio: 'Short original biography.', seoTitle: '', seoDesc: '', slug: '' },
    ratings: { title: 'Example ratings report', date: today(), summary: 'Ratings summary paragraph.', slug: '', episodes: [] },
    news: { title: 'Example headline', date: today(), category: 'News', summary: 'One line summary', related: 'example-drama', body: 'First paragraph.\n\nSecond paragraph.', seoTitle: '', seoDesc: '', slug: '' },
  }[type];
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return cols.join(',') + '\n' + cols.map(c => esc(sample[c])).join(',') + '\n';
}
