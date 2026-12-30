// Shared page renderers for DramaNest.
// Used by build.js (static build) and worker.js (admin "preview" endpoint), so a
// preview in the admin panel is the exact page the build would publish.
// Pure functions only: no fs, no network, no Node-only APIs.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const isISODate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const fmtDate = d => !d ? 'TBA' : isISODate(d) ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : String(d);
export const initials = s => String(s || '').split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const metaClean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/#[\p{L}\p{N}_-]+/gu, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/[|*_~]/g, ' ').replace(/\s+/g, ' ').trim();
const metaClip = (value, max = 155) => { const clean = metaClean(value); if (clean.length <= max) return clean; const cut = clean.slice(0, max - 1); return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trimEnd() + '…'; };
const metaTitle = (value, max = 56) => metaClip(value, max);

export function uniqueEpisodes(episodes = []) {
  const seen = new Set();
  return (Array.isArray(episodes) ? episodes : []).filter(ep => {
    const drama = String(ep?.drama || '').trim(), episode = String(ep?.episode || '').trim();
    if (!drama || !episode) return true;
    const key = drama.toLocaleLowerCase() + '::' + episode.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

export function ratingSummary(summary) {
  if (!summary) return '';
  const safe = esc(summary);
  if (String(summary).trim().length <= 220) return `<p class="lede rating-summary">${safe}</p>`;
  return `<details class="rating-expand"><summary><span class="rating-preview">${safe}</span><span class="read-more"><span class="more-label">View more ↓</span><span class="less-label">View less ↑</span></span></summary><div class="rating-full">${safe}</div></details>`;
}

export function makeRenderer({ site, titles, people, news, ratings = [] }) {
  const P = Object.fromEntries(people.map(p => [p.slug, p]));
  const T = Object.fromEntries(titles.map(t => [t.slug, t]));
  const byDateDesc = (a, b) => (b.release || b.date || '').localeCompare(a.release || a.date || '');
  const newsText = n => [n?.description, ...(Array.isArray(n?.bodyBlocks) ? n.bodyBlocks.filter(b => b?.type === 'paragraph').map(b => b.text) : []), n?.body].filter(x => typeof x === 'string' && x.trim()).join('\n\n');
  const newsSnippet = n => metaClip(n?.summary || newsText(n) || n?.title || '');

  // Image paths: full https links are used as-is; uploaded ones (images/...) are made relative to the page.
  const img = (src, r) => /^(https?:|data:)/.test(String(src || '')) ? String(src) : r + String(src || '').replace(/^\//, '');

  function poster(t, r, size = '') {
    const inner = t.poster
      ? `<img src="${esc(img(t.poster, r))}" alt="${esc(t.title)} poster" loading="lazy">`
      : `<span class="poster-mono">${esc(initials(t.title))}</span><span class="poster-name">${esc(t.title)}</span>`;
    return `<div class="poster ${size}" style="--h:${t.hue ?? 200}">${inner}</div>`;
  }
  function avatar(p, r, cls = '') {
    return p.photo ? `<img class="avatar ${cls}" src="${esc(img(p.photo, r))}" alt="${esc(p.name)}" loading="lazy">` : `<span class="avatar ${cls}">${esc(initials(p.name))}</span>`;
  }
  const rating = t => t.rating == null ? `<span class="score score-tba">TBA</span>` : `<span class="score" title="Rating out of 10">★ ${Number(t.rating).toFixed(1)}</span>`;
  const gal = (x, r) => x.gallery?.length ? `<section class="sec"><h2>Gallery</h2><div class="row">${x.gallery.map(g => `<img src="${esc(img(g, r))}" alt="" loading="lazy">`).join('')}</div></section>` : '';
  function card(t, r) {
    return `<a class="card" href="${r}titles/${t.slug}.html">${poster(t.thumb ? { ...t, poster: t.thumb } : t, r)}
  <div class="card-body"><h3>${esc(t.title)}</h3>
  <p class="meta">${esc(t.country)} · ${t.type} · ${t.year}</p>${rating(t)}</div></a>`;
  }
  function ad(label = 'Advertisement') {
    if (site.adsenseClient) return `<div class="ad"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(site.adsenseClient)}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
    return site.showAdPlaceholders ? `<div class="ad ad-ph" aria-hidden="true">${label} space</div>` : '';
  }

  function page({ rel, title, desc, body, schema, noindex, nav }) {
    const r = '../'.repeat(rel.split('/').length - 1);
    const brandSuffix = ` | ${site.name}`;\n  const rawTitle = title ? String(title).replace(new RegExp(`\\\\s*\\\\|\\\\s*${site.name.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\  const full = title ? (String(title).endsWith(`| ${site.name}`) ? String(title) : `${title} | ${site.name}`) : `${site.name}: ${site.tagline}`;')}\\\\s*// Shared page renderers for DramaNest.
// Used by build.js (static build) and worker.js (admin "preview" endpoint), so a
// preview in the admin panel is the exact page the build would publish.
// Pure functions only: no fs, no network, no Node-only APIs.

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const isISODate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(new Date(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
export const fmtDate = d => !d ? 'TBA' : isISODate(d) ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : String(d);
export const initials = s => String(s || '').split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const metaClean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/#[\p{L}\p{N}_-]+/gu, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/[|*_~]/g, ' ').replace(/\s+/g, ' ').trim();
const metaClip = (value, max = 155) => { const clean = metaClean(value); if (clean.length <= max) return clean; const cut = clean.slice(0, max - 1); return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).trimEnd() + '…'; };
const metaTitle = (value, max = 56) => metaClip(value, max);

export function uniqueEpisodes(episodes = []) {
  const seen = new Set();
  return (Array.isArray(episodes) ? episodes : []).filter(ep => {
    const drama = String(ep?.drama || '').trim(), episode = String(ep?.episode || '').trim();
    if (!drama || !episode) return true;
    const key = drama.toLocaleLowerCase() + '::' + episode.toLocaleLowerCase();
    if (seen.has(key)) return false;
    seen.add(key); return true;
  });
}

export function ratingSummary(summary) {
  if (!summary) return '';
  const safe = esc(summary);
  if (String(summary).trim().length <= 220) return `<p class="lede rating-summary">${safe}</p>`;
  return `<details class="rating-expand"><summary><span class="rating-preview">${safe}</span><span class="read-more"><span class="more-label">View more ↓</span><span class="less-label">View less ↑</span></span></summary><div class="rating-full">${safe}</div></details>`;
}

export function makeRenderer({ site, titles, people, news, ratings = [] }) {
  const P = Object.fromEntries(people.map(p => [p.slug, p]));
  const T = Object.fromEntries(titles.map(t => [t.slug, t]));
  const byDateDesc = (a, b) => (b.release || b.date || '').localeCompare(a.release || a.date || '');
  const newsText = n => [n?.description, ...(Array.isArray(n?.bodyBlocks) ? n.bodyBlocks.filter(b => b?.type === 'paragraph').map(b => b.text) : []), n?.body].filter(x => typeof x === 'string' && x.trim()).join('\n\n');
  const newsSnippet = n => metaClip(n?.summary || newsText(n) || n?.title || '');

  // Image paths: full https links are used as-is; uploaded ones (images/...) are made relative to the page.
  const img = (src, r) => /^(https?:|data:)/.test(String(src || '')) ? String(src) : r + String(src || '').replace(/^\//, '');

  function poster(t, r, size = '') {
    const inner = t.poster
      ? `<img src="${esc(img(t.poster, r))}" alt="${esc(t.title)} poster" loading="lazy">`
      : `<span class="poster-mono">${esc(initials(t.title))}</span><span class="poster-name">${esc(t.title)}</span>`;
    return `<div class="poster ${size}" style="--h:${t.hue ?? 200}">${inner}</div>`;
  }
  function avatar(p, r, cls = '') {
    return p.photo ? `<img class="avatar ${cls}" src="${esc(img(p.photo, r))}" alt="${esc(p.name)}" loading="lazy">` : `<span class="avatar ${cls}">${esc(initials(p.name))}</span>`;
  }
  const rating = t => t.rating == null ? `<span class="score score-tba">TBA</span>` : `<span class="score" title="Rating out of 10">★ ${Number(t.rating).toFixed(1)}</span>`;
  const gal = (x, r) => x.gallery?.length ? `<section class="sec"><h2>Gallery</h2><div class="row">${x.gallery.map(g => `<img src="${esc(img(g, r))}" alt="" loading="lazy">`).join('')}</div></section>` : '';
  function card(t, r) {
    return `<a class="card" href="${r}titles/${t.slug}.html">${poster(t.thumb ? { ...t, poster: t.thumb } : t, r)}
  <div class="card-body"><h3>${esc(t.title)}</h3>
  <p class="meta">${esc(t.country)} · ${t.type} · ${t.year}</p>${rating(t)}</div></a>`;
  }
  function ad(label = 'Advertisement') {
    if (site.adsenseClient) return `<div class="ad"><ins class="adsbygoogle" style="display:block" data-ad-client="${esc(site.adsenseClient)}" data-ad-format="auto" data-full-width-responsive="true"></ins><script>(adsbygoogle=window.adsbygoogle||[]).push({});</script></div>`;
    return site.showAdPlaceholders ? `<div class="ad ad-ph" aria-hidden="true">${label} space</div>` : '';
  }

  function page({ rel, title, desc, body, schema, noindex, nav }) {
    const r = '../'.repeat(rel.split('/').length - 1);
  ), '') : `${site.name}: ${site.tagline}`;\n  const titleLimit = Math.max(20, 60 - brandSuffix.length);\n  const full = `${metaTitle(rawTitle, titleLimit)}${brandSuffix}`;
    const base = String(site.url || '').replace(/\/$/, '');
    const canonical = rel === 'index.html' ? base + '/' : base + '/' + rel.replace(/\.html$/, '');
    const link = (href, label, key) => `<a href="${r}${href}"${nav === key ? ' aria-current="page"' : ''}>${label}</a>`;
    const head = `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(full)}</title>
<meta name="claude:viewport-fit-sides" content="cover">
<meta name="description" content="${esc(desc || site.tagline)}">
${noindex ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${esc(canonical)}">`}
<meta property="og:title" content="${esc(full)}"><meta property="og:description" content="${esc(desc || site.tagline)}"><meta property="og:type" content="website">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Sora:wght@600;700;800&display=swap">
<link rel="icon" type="image/svg+xml" href="${r}favicon.svg">
<link rel="apple-touch-icon" type="image/svg+xml" href="${r}dramaupdates-logo.svg">
<meta name="theme-color" content="#0e1312">
<script async src="https://www.googletagmanager.com/gtag/js?id=G-E8DLV1WECE"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-E8DLV1WECE');
</script>
<link rel="stylesheet" href="${r}assets/style.css">
${site.adsenseClient ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(site.adsenseClient)}" crossorigin="anonymous"></script>` : ''}
${schema ? `<script type="application/ld+json">${JSON.stringify(schema).replace(/</g, '\\u003c')}</script>` : ''}`;
    const content = `<header class="top"><div class="wrap top-in">
  <a class="brand" href="${r}index.html" aria-label="${esc(site.name)} home"><span class="brand-icon" aria-hidden="true"><svg viewBox="0 0 64 64" role="img"><rect x="2" y="2" width="60" height="60" rx="16" fill="#102a2a"/><path d="M14 17h12c10 0 16 6 16 15S36 47 26 47H14V17zm10 8v14h2c5 0 8-3 8-7s-3-7-8-7h-2z" fill="#fff"/><path d="M43 17h5v17c0 5 2 8 5 8s5-3 5-8V17h5v18c0 9-4 14-10 14s-10-5-10-14V17z" fill="#55d6b2"/></svg></span><span class="brand-text"><strong>DramaUpdates</strong><small>Asian Drama · Movies · News</small></span></a>
  <nav class="nav">${link('browse.html', 'Dramas &amp; Movies', 'browse')}${link('news.html', 'News', 'news')}${link('people.html', 'Actors', 'actors')}${link('upcoming.html', 'Upcoming', 'upcoming')}${link('ratings.html', 'Ratings', 'ratings')}</nav>
  <form class="search" action="${r}browse.html" role="search"><label class="sr" for="q">Search titles</label><input id="q" name="q" type="search" placeholder="Search dramas, movies…"></form>
</div></header>
<main class="wrap">${body}</main>
<footer class="foot"><div class="wrap foot-in">
  <div><strong>${esc(site.name)}</strong><p>${esc(site.tagline)}</p></div>
  <nav>${link('about.html', 'About', '')}${link('contact.html', 'Contact', '')}${link('privacy.html', 'Privacy Policy', '')}${link('terms.html', 'Terms', '')}</nav>
  <p class="small">© ${new Date().getFullYear()} ${esc(site.name)}. Ratings are our editors' scores out of 10.</p>
</div></footer>
<script src="${r}assets/app.js"></script>`;
    return `<!doctype html>\n<html lang="en">\n<head>\n${head}\n</head>\n<body>\n${content}\n</body>\n</html>\n`.replace(/\.html(?=[?#"'])/g, '');
  }

  function newsItem(n, r, prioritizeImage = false) {
    return `<a class="news-item${n.image ? ' has-img' : ''}" href="${r}news/${n.slug}.html"><span class="tag">${esc(n.category)}</span><h3>${esc(n.title)}</h3>${n.image ? `<img src="${esc(img(n.image, r))}" alt="${esc(n.title)}" width="800" height="1000" decoding="async" fetchpriority="${prioritizeImage ? 'high' : 'auto'}" loading="${prioritizeImage ? 'eager' : 'lazy'}">` : ''}<p class="news-summary">${esc(n.summary || newsSnippet(n))}</p><span class="read-more">Read more →</span><time datetime="${n.date}">${fmtDate(n.date)}</time></a>`;
  }

  /* ---------- title page ---------- */
  function renderCast(t, r) {
    const entries = t.cast?.length ? t.cast : (t.castDetails || []).map(c => ({ ...c, person: '', role: /support/i.test(c.role || '') ? 'Supporting' : 'Main' }));
    if (!entries.length) return '';
    const card = c => {
      const p = c.person ? P[c.person] : null;
      const name = c.name || p?.name || '';
      const photo = c.photo ? img(c.photo, r) : (p?.photo ? img(p.photo, r) : '');
      const picture = photo ? `<img class="cast-photo" src="${esc(photo)}" alt="${esc(name)}" style="width:84px;height:112px;object-fit:cover;border-radius:8px;flex:none">` : (p ? avatar(p, r) : `<span class="avatar">${esc(initials(name))}</span>`);
      const content = `<span><b>${esc(name)}</b><small>${esc(c.character || c.role || '')}</small></span>`;
      return p ? `<a class="person person-photo" href="${r}people/${p.slug}.html">${picture}${content}</a>` : `<div class="person person-photo">${picture}${content}</div>`;
    };
    const main = entries.filter(c => !/support/i.test(c.role || ''));
    const supporting = entries.filter(c => /support/i.test(c.role || ''));
    return `<section class="sec">${main.length ? `<h2>Main Cast</h2><div class="cast cast-photo-grid">${main.map(card).join('')}</div>` : ''}${supporting.length ? `<h2 style="margin-top:28px">Supporting Cast</h2><div class="cast cast-photo-grid">${supporting.map(card).join('')}</div>` : ''}</section>`;
  }
  function titlePage(t, rel = `titles/${t.slug}.html`) {
    const related = titles.filter(x => x.slug !== t.slug && x.genres.some(g => t.genres.includes(g))).slice(0, 6);
    const tNews = news.filter(n => n.related.includes(t.slug));
    return page({
      rel, title: t.seoTitle || `${t.title} (${t.year})`,
      desc: t.seoDesc || `${t.title} (${t.year}) ${t.country} ${t.type.toLowerCase()}: cast, episodes, rating, where to watch and news.`,
      noindex: /sample synopsis/i.test(t.synopsis || ''),
      schema: { '@context': 'https://schema.org', '@type': t.type === 'Movie' ? 'Movie' : 'TVSeries', name: t.title, alternateName: [t.native, t.alternativeTitle].filter(Boolean).length ? [t.native, t.alternativeTitle].filter(Boolean) : undefined, genre: t.genres, datePublished: isISODate(t.premieresOn) ? t.premieresOn : (isISODate(t.release) ? t.release : undefined), countryOfOrigin: t.country, description: t.synopsis, actor: t.cast.map(c => ({ '@type': 'Person', name: P[c.person]?.name })) },
      body: `<article class="detail" style="--h:${t.hue}">
  ${poster(t, '../', 'poster-lg')}
  <div class="detail-main">
    <p class="eyebrow">${esc(t.country)} ${t.type} · <span class="status status-${t.status.toLowerCase()}">${t.status}</span></p>
    <h1>${esc(t.title)}</h1>${t.native ? `<p class="hero-native">${esc(t.native)}</p>` : ''}${t.alternativeTitle ? `<p class="hero-native"><span class="muted">Alternative title: </span>${esc(t.alternativeTitle)}</p>` : ''}
    <div class="big-score">${t.rating == null ? '<b>TBA</b><span>Not rated yet</span>' : `<b>${Number(t.rating).toFixed(1)}</b><span>/ 10 editors' score</span>`}</div>
    <p class="synopsis">${esc(t.synopsis)}</p>
    <dl class="facts">
      <div><dt>Premieres</dt><dd>${esc(t.release || 'TBA')}</dd></div>
      ${t.premieresOn ? `<div><dt>Premieres On</dt><dd>${esc(t.premieresOn)}</dd></div>` : ''}
      <div><dt>${t.type === 'Movie' ? 'Format' : 'Episodes'}</dt><dd>${t.type === 'Movie' ? 'Feature film' : t.episodes}</dd></div>
      ${t.director ? `<div><dt>Director</dt><dd>${esc(t.director)}</dd></div>` : ''}
      <div><dt>Original Network</dt><dd>${esc(t.network || 'TBA')}</dd></div>
      <div><dt>Genres</dt><dd>${t.genres.map(g => `<a href="../browse.html?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join(', ')}</dd></div>
      <div><dt>Where to watch</dt><dd>${esc(t.watch)}</dd></div>
      ${t.duration ? `<div><dt>Episode duration</dt><dd>${esc(t.duration)}</dd></div>` : ''}
      ${t.screenwriter ? `<div><dt>Screenwriter</dt><dd>${esc(t.screenwriter)}</dd></div>` : ''}
      ${t.alternativeTitle ? `<div><dt>Alternative title</dt><dd>${esc(t.alternativeTitle)}</dd></div>` : ''}${t.alsoKnownAs?.length ? `<div><dt>Also known as</dt><dd>${t.alsoKnownAs.map(esc).join(', ')}</dd></div>` : ''}
      ${t.tags?.length ? `<div><dt>Tags</dt><dd>${t.tags.map(esc).join(', ')}</dd></div>` : ''}
    </dl>
  </div>
</article>
${t.synopsisLong?.length ? `<section class="sec"><h2>Synopsis</h2><article class="article">${t.synopsisLong.map(p => `<p style="margin:0 0 20px;line-height:1.75">${esc(p)}</p>`).join('')}</article></section>` : ''}
${gal(t, '../')}
${renderCast(t, '../')}
${ad()}
${tNews.length ? `<section class="sec"><h2>News</h2><div class="news-list">${tNews.map(n => newsItem(n, '../')).join('')}</div></section>` : ''}
${related.length ? `<section class="sec"><h2>You might also like</h2>${`<div class="row">${related.map(x => card(x, '../')).join('')}</div>`}</section>` : ''}`
    });
  }

  /* ---------- person page ---------- */
  function personPage(p, rel = `people/${p.slug}.html`) {
    const works = titles.filter(t => t.cast.some(c => c.person === p.slug)).sort(byDateDesc);
    const creditText = works.length ? `Credits listed on DramaUpdates include ${works.map(t => `${t.title} (${t.year})${t.cast.find(c => c.person === p.slug)?.character ? ` as ${t.cast.find(c => c.person === p.slug).character}` : ''}`).join('; ')}. Explore the cast, characters, genres, release information and ratings for each title below.` : `This DramaUpdates profile collects available screen credits and related drama and movie information. More verified credits and biography details will be added as they become available.`;
    const bioParagraphs = String(p.bio || '').trim().split(/\n\s*\n+/).filter(Boolean);
    const creditDetails = works.map(t => { const c = t.cast.find(x => x.person === p.slug); const facts = [t.country, t.type, t.year, ...(t.genres || [])].filter(Boolean).join(' · '); return `<section class="profile-credit-detail"><h2>${esc(t.title)}</h2><p class="profile-meta">${esc(facts)}${c?.character ? ` · Character: ${esc(c.character)}` : ''}</p>${t.synopsis ? `<p>${esc(t.synopsis)}</p>` : ''}</section>`; }).join('');
    return page({
      rel, title: p.seoTitle || p.name, desc: p.seoDesc || `${p.name} actor profile: explore drama and movie credits, character roles, release years and related cast information on DramaUpdates.`,
      schema: { '@context': 'https://schema.org', '@type': 'Person', name: p.name, alternateName: p.native || undefined, birthDate: p.born || undefined, nationality: p.country, jobTitle: p.job },
      noindex: /sample profile/i.test(p.bio || '') || (!String(p.bio || '').trim() && !works.length),
      body: `<article class="person-profile">
  <div class="person-profile-photo">${p.photo ? `<img class="profile-photo" src="${esc(img(p.photo, '../'))}" alt="${esc(p.name)}" fetchpriority="high">` : avatar(p, '../', 'avatar-lg')}</div>
  <header class="person-profile-heading">
    <h1>${esc(p.name)}</h1>
    ${p.native ? `<p class="profile-native">${esc(p.native)}</p>` : ''}
    <p class="profile-meta">${[p.job, p.country].filter(Boolean).map(esc).join(' · ')}</p>
    ${p.born ? `<p class="profile-born">Born ${fmtDate(p.born)}</p>` : ''}
  </header>
  ${bioParagraphs.length ? `<div class="person-profile-bio">${bioParagraphs.map(paragraph => `<p>${esc(paragraph)}</p>`).join('')}</div>` : `<div class="person-profile-bio"><p>${esc(creditText)}</p>${creditDetails}</div>`}
  </article>
  ${gal(p, '../')}
  <section class="sec"><h2>Filmography</h2><table class="films"><thead><tr><th>Year</th><th>Title</th><th>Role</th><th>Rating</th></tr></thead><tbody>
  ${works.map(t => `<tr><td>${t.year}</td><td><a href="../titles/${t.slug}.html">${esc(t.title)}</a> <small>${t.type}</small></td><td>${esc(t.cast.find(c => c.person === p.slug).role)}</td><td>${t.rating ?? 'TBA'}</td></tr>`).join('')}
  </tbody></table></section>${ad()}`
    });
  }

  /* ---------- news article ---------- */
  function ratingPage(n, rel = `ratings/${n.slug}.html`) {
    const firstSummary = String(n.summary || '').split(/\n\s*\n/).find(x => x.trim()) || '';
    return page({ rel, title: metaTitle(n.title), desc: metaClip(firstSummary || n.title), nav: 'ratings', body: `<article class="article article-block-layout"><style>.article-block-layout .article-block-heading{margin:34px 0 14px;line-height:1.25}.article-block-layout .article-block-subheading{margin:26px 0 10px;line-height:1.35}.article-block-layout .article-block-paragraph{margin:0 0 22px;line-height:1.75;white-space:pre-wrap}.article-block-layout .article-block-image{margin:26px 0}.article-block-layout .article-block-image .article-img{display:block;margin:0;max-width:100%;height:auto}.article-block-layout figcaption{margin-top:8px;color:var(--muted);font-size:13px}</style><p class="eyebrow">Ratings · ${fmtDate(n.date)}</p><h1>${esc(n.title)}</h1>${n.image ? `<img class="article-img" src="${esc(img(n.image, '../'))}" alt="${esc(n.title)} ratings chart" fetchpriority="high" decoding="async">` : ''}<div style="overflow-x:auto"><table class="films"><thead><tr><th>Drama</th><th>Episode</th><th>Nationwide Rating</th><th>Seoul Rating</th></tr></thead><tbody>${uniqueEpisodes(n.episodes).map(e => `<tr><td>${esc(e.drama)}</td><td>${esc(e.episode)}</td><td>${esc(e.nationwide)}%</td><td>${esc(e.seoul)}%</td></tr>`).join('')}</tbody></table></div>${ratingSummary(n.summary)}${ad()}</article>` });
  }

  function newsPage(n, rel = `news/${n.slug}.html`) {
    return page({
      rel, title: n.seoTitle || metaTitle(n.title), desc: n.seoDesc || newsSnippet(n),
      noindex: /sample (?:article|list)|fictional actor|replace with/i.test(`${n.body || ''} ${n.summary || ''} ${n.description || ''} ${(n.bodyBlocks || []).map(b => b?.text || '').join(' ')}`),
      schema: { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: n.title, description: n.seoDesc || newsSnippet(n), datePublished: n.date, image: n.image ? img(n.image, '../') : undefined, publisher: { '@type': 'Organization', name: site.name } },
      body: `<article class="article"><p class="eyebrow">${esc(n.category)} · <time datetime="${n.date}">${fmtDate(n.date)}</time></p><h1>${esc(n.title)}</h1>${n.image ? `<img class="article-img" src="${esc(img(n.image, '../'))}" alt="${esc(n.title)}" width="800" height="1000" fetchpriority="high" decoding="async">` : ''}<p class="lede">${esc(n.summary)}</p>${n.description ? `<div class="news-description" style="margin:0 0 24px;line-height:1.75;white-space:pre-wrap">${esc(n.description)}</div>` : ""}
${Array.isArray(n.bodyBlocks) && n.bodyBlocks.length ? n.bodyBlocks.map(b => { if(b.type==='heading') return '<h2 class="article-block-heading">'+esc(b.text||'').replace(/\n/g,'<br>')+'</h2>'; if(b.type==='subheading') return '<h3 class="article-block-subheading">'+esc(b.text||'').replace(/\n/g,'<br>')+'</h3>'; if(b.type==='paragraph') return '<p class="article-block-paragraph">'+esc(b.text||'').replace(/\n/g,'<br>')+'</p>'; if(b.type==='image' && b.image) return '<figure class="article-block-image"><img class="article-img" loading="lazy" decoding="async" src="'+esc(img(b.image,'../'))+'" alt="'+esc(b.caption||n.title)+'" width="800" height="1000">'+(b.caption?'<figcaption>'+esc(b.caption)+'</figcaption>':'')+'</figure>'; if(b.type==='spacer') return '<div aria-hidden="true" style="height:'+Math.max(0,Math.min(160,Number(b.height)||32))+'px"></div>'; return ''; }).join('\n') : String(n.body || '').split(/\n\n+/).map(p => '<p style="margin:0 0 24px;line-height:1.75;white-space:pre-wrap">'+esc(p)+'</p>').join('\n')}
${n.releaseDate ? `<section style="margin:30px 0;padding:22px;border:1px solid #555;border-radius:12px"><h2>Premiere &amp; Streaming</h2><p><strong>Release date:</strong> ${esc(n.releaseDate)}</p><p><strong>Platform:</strong> ${esc(n.platform || "TBA")}</p></section>` : ""}
${n.cast?.length ? `<section style="margin:32px 0"><h2>Lead Cast &amp; Characters</h2><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:16px">${n.cast.map(c => `<div><img src="${esc(img(c.photo, "../"))}" alt="${esc(c.name)}" loading="lazy" decoding="async" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:10px"><h3>${esc(c.name)}</h3><p>${esc(c.role)}</p></div>`).join("")}</div></section>` : ""}
${gal(n, '../')}
${ad()}
${n.related.length ? `<h2>Titles in this story</h2>${`<div class="row">${n.related.map(s => T[s]).filter(Boolean).map(x => card(x, '../')).join('')}</div>`}` : ''}</article>`
    });
  }

  return { esc, fmtDate, initials, img, poster, avatar, rating, gal, card, ad, page, newsItem, titlePage, personPage, newsPage, ratingPage, ratingSummary, uniqueEpisodes, byDateDesc, P, T };
}
