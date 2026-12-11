// DramaNest static site generator. Run: node build.js  -> output in ./dist
// Edit the files in ./data, run again, and upload ./dist (Netlify / Cloudflare Pages do this for you).
const fs = require('fs'), path = require('path');
const ROOT = __dirname, OUT = path.join(ROOT, 'dist');
// Works with files in data/ and assets/ folders, or with every file side by side in one folder (easy phone upload).
const DATA = fs.existsSync(path.join(ROOT, 'data', 'site.json')) ? path.join(ROOT, 'data') : ROOT;
const ASSETS = fs.existsSync(path.join(ROOT, 'assets', 'style.css')) ? path.join(ROOT, 'assets') : ROOT;
const read = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const site = read('site.json'), titles = read('titles.json'), people = read('people.json'), news = read('news.json');
const PREVIEW = process.argv.includes('--preview');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = Object.fromEntries(people.map(p => [p.slug, p]));
const T = Object.fromEntries(titles.map(t => [t.slug, t]));
const byDateDesc = (a, b) => (b.release || b.date || '').localeCompare(a.release || a.date || '');
const fmtDate = d => !d ? 'TBA' : new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const initials = s => s.split(/\s+/).filter(w => /^[A-Za-z]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();

fs.rmSync(OUT, { recursive: true, force: true });
function write(rel, html) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); }

/* ---------- shared pieces ---------- */
function poster(t, r, size = '') {
  const inner = t.poster
    ? `<img src="${esc(img(t.poster, r))}" alt="${esc(t.title)} poster" loading="lazy">`
    : `<span class="poster-mono">${esc(initials(t.title))}</span><span class="poster-name">${esc(t.title)}</span>`;
  return `<div class="poster ${size}" style="--h:${t.hue ?? 200}">${inner}</div>`;
}
// Image paths: full https links are used as-is; uploaded ones (images/...) are made relative to the page.
function img(src, r) { return /^https?:\/\//.test(src) ? src : r + src.replace(/^\//, ''); }
function avatar(p, r, cls = '') {
  return p.photo ? `<img class="avatar ${cls}" src="${esc(img(p.photo, r))}" alt="${esc(p.name)}" loading="lazy">` : `<span class="avatar ${cls}">${esc(initials(p.name))}</span>`;
}
function rating(t) {
  return t.rating == null ? `<span class="score score-tba">TBA</span>` : `<span class="score" title="Rating out of 10">★ ${t.rating.toFixed(1)}</span>`;
}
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
  const full = title ? `${title} | ${site.name}` : `${site.name}: ${site.tagline}`;
  const canonical = site.url.replace(/\/$/, '') + '/' + rel.replace(/index\.html$/, '');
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
<link rel="stylesheet" href="${r}assets/style.css">
${site.adsenseClient ? `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${esc(site.adsenseClient)}" crossorigin="anonymous"></script>` : ''}
${schema ? `<script type="application/ld+json">${JSON.stringify(schema)}</script>` : ''}`;
  const content = `<header class="top"><div class="wrap top-in">
  <a class="brand" href="${r}index.html"><span class="brand-mark">◐</span>${esc(site.name)}</a>
  <nav class="nav">${link('browse.html?type=Drama', 'Dramas', 'dramas')}${link('browse.html?type=Movie', 'Movies', 'movies')}${link('upcoming.html', 'Upcoming', 'upcoming')}${link('news.html', 'News', 'news')}</nav>
  <form class="search" action="${r}browse.html" role="search"><label class="sr" for="q">Search titles</label><input id="q" name="q" type="search" placeholder="Search dramas, movies…"></form>
</div></header>
<main class="wrap">${body}</main>
<footer class="foot"><div class="wrap foot-in">
  <div><strong>${esc(site.name)}</strong><p>${esc(site.tagline)}</p></div>
  <nav>${link('about.html', 'About', '')}${link('contact.html', 'Contact', '')}${link('privacy.html', 'Privacy Policy', '')}${link('terms.html', 'Terms', '')}</nav>
  <p class="small">© ${new Date().getFullYear()} ${esc(site.name)}. Ratings are our editors' scores out of 10.</p>
</div></footer>
<script src="${r}assets/app.js"></script>`;
  if (PREVIEW && rel === 'index.html') return head.replace(/<meta charset[^>]*>\n<meta name="viewport"[^>]*>\n/, '') + '\n' + content;
  return `<!doctype html>\n<html lang="en">\n<head>\n${head}\n</head>\n<body>\n${content}\n</body>\n</html>\n`;
}

/* ---------- home ---------- */
const airing = titles.filter(t => t.status === 'Airing');
const upcoming = titles.filter(t => t.status === 'Upcoming').sort((a, b) => a.release.localeCompare(b.release));
const topRated = titles.filter(t => t.rating != null).sort((a, b) => b.rating - a.rating);
const latestNews = [...news].sort(byDateDesc);
const F = T[site.featured] || topRated[0] || titles[0];
const row = (list, r) => `<div class="row">${list.map(t => card(t, r)).join('')}</div>`;
const newsItem = (n, r) => `<a class="news-item${n.image ? ' has-img' : ''}" href="${r}news/${n.slug}.html">${n.image ? `<img src="${esc(img(n.image, r))}" alt="" loading="lazy">` : ''}<span class="tag">${esc(n.category)}</span><h3>${esc(n.title)}</h3><p>${esc(n.summary)}</p><time datetime="${n.date}">${fmtDate(n.date)}</time></a>`;

write('index.html', page({
  rel: 'index.html', desc: site.tagline,
  schema: { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: site.url, potentialAction: { '@type': 'SearchAction', target: site.url + '/browse.html?q={q}', 'query-input': 'required name=q' } },
  body: `${F ? `<section class="hero" style="--h:${F.hue}">
  <div class="hero-text"><p class="eyebrow">${F.status === 'Airing' ? 'Now airing' : 'Featured'} · ${esc(F.country)}</p>
  <h1>${esc(F.title)}</h1><p class="hero-native">${esc(F.native)}</p>
  <p>${esc(F.synopsis)}</p>
  <div class="hero-meta">${rating(F)}<span>${F.episodes} ${F.episodes === 1 ? 'film' : 'episodes'}</span><span>${F.genres.map(esc).join(', ')}</span></div>
  <a class="btn" href="titles/${F.slug}.html">Cast, rating & details</a></div>
  ${poster(F, '', 'poster-lg')}
</section>` : ''}
<section class="sec"><div class="sec-head"><h2>Airing now</h2><a href="browse.html?status=Airing">See all</a></div>${row(airing, '')}</section>
${ad()}
<section class="sec"><div class="sec-head"><h2>Top rated</h2><a href="browse.html?sort=rating">See all</a></div>${row(topRated.slice(0, 8), '')}</section>
<section class="split">
  <div class="sec"><div class="sec-head"><h2>Coming soon</h2><a href="upcoming.html">Full calendar</a></div>
  <ol class="up-list">${upcoming.map(t => `<li><a href="titles/${t.slug}.html"><time class="up-date" datetime="${t.release}">${fmtDate(t.release)}</time><span class="up-title">${esc(t.title)}</span><span class="up-meta">${esc(t.country)} ${t.type}</span><span class="countdown" data-date="${t.release}"></span></a></li>`).join('')}</ol></div>
  <div class="sec"><div class="sec-head"><h2>Latest news</h2><a href="news.html">All news</a></div>
  <div class="news-list">${latestNews.slice(0, 4).map(n => newsItem(n, '')).join('')}</div></div>
</section>`
}));

/* ---------- browse (client-side filter over all titles) ---------- */
const countries = [...new Set(titles.map(t => t.country))].sort();
const genres = [...new Set(titles.flatMap(t => t.genres))].sort();
const opt = (v, l = v) => `<option value="${esc(v)}">${esc(l)}</option>`;
write('browse.html', page({
  rel: 'browse.html', title: 'Browse dramas & movies', desc: 'Browse and filter Asian dramas and movies by country, genre, status and rating.', nav: 'browse',
  body: `<h1 class="page-title">Browse</h1>
<form class="filters" id="filters">
  <label>Search<input id="f-q" name="q" type="search" placeholder="Title or actor"></label>
  <label>Type<select id="f-type" name="type">${opt('', 'All')}${opt('Drama')}${opt('Movie')}</select></label>
  <label>Country<select id="f-country" name="country">${opt('', 'All')}${countries.map(c => opt(c)).join('')}</select></label>
  <label>Genre<select id="f-genre" name="genre">${opt('', 'All')}${genres.map(g => opt(g)).join('')}</select></label>
  <label>Status<select id="f-status" name="status">${opt('', 'All')}${opt('Airing')}${opt('Completed')}${opt('Upcoming')}</select></label>
  <label>Sort<select id="f-sort" name="sort">${opt('new', 'Newest')}${opt('rating', 'Highest rated')}${opt('az', 'A to Z')}</select></label>
</form>
<p class="count" id="count"></p>
<div class="grid" id="results">${[...titles].sort(byDateDesc).map(t => `<div data-item='${esc(JSON.stringify({ title: t.title, native: t.native, type: t.type, country: t.country, genres: t.genres, status: t.status, rating: t.rating, release: t.release, cast: t.cast.map(c => P[c.person]?.name || '') }))}'>${card(t, '')}</div>`).join('')}</div>
<p class="empty" id="empty" hidden>No titles match these filters. Clear a filter to see more.</p>`
}));

/* ---------- upcoming ---------- */
write('upcoming.html', page({
  rel: 'upcoming.html', title: 'Upcoming dramas & movies', desc: 'Release calendar for upcoming Asian dramas and movies, with countdowns.', nav: 'upcoming',
  body: `<h1 class="page-title">Upcoming releases</h1>
<div class="up-grid">${upcoming.map(t => `<a class="up-card" href="titles/${t.slug}.html">${poster(t, '')}<div><time datetime="${t.release}">${fmtDate(t.release)}</time><h3>${esc(t.title)}</h3><p class="meta">${esc(t.country)} · ${t.type} · ${esc(t.network)}</p><span class="countdown" data-date="${t.release}"></span></div></a>`).join('')}</div>${ad()}`
}));

/* ---------- title pages ---------- */
for (const t of titles) {
  const related = titles.filter(x => x.slug !== t.slug && x.genres.some(g => t.genres.includes(g))).slice(0, 6);
  const tNews = news.filter(n => n.related.includes(t.slug));
  write(`titles/${t.slug}.html`, page({
    rel: `titles/${t.slug}.html`, title: t.seoTitle || `${t.title} (${t.year})`,
    desc: t.seoDesc || `${t.title} (${t.year}) ${t.country} ${t.type.toLowerCase()}: cast, episodes, rating, where to watch and news.`,
    schema: { '@context': 'https://schema.org', '@type': t.type === 'Movie' ? 'Movie' : 'TVSeries', name: t.title, alternateName: t.native || undefined, genre: t.genres, datePublished: t.release, countryOfOrigin: t.country, description: t.synopsis, actor: t.cast.map(c => ({ '@type': 'Person', name: P[c.person]?.name })) },
    body: `<article class="detail" style="--h:${t.hue}">
  ${poster(t, '../', 'poster-lg')}
  <div class="detail-main">
    <p class="eyebrow">${esc(t.country)} ${t.type} · <span class="status status-${t.status.toLowerCase()}">${t.status}</span></p>
    <h1>${esc(t.title)}</h1>${t.native ? `<p class="hero-native">${esc(t.native)}</p>` : ''}
    <div class="big-score">${t.rating == null ? '<b>TBA</b><span>Not rated yet</span>' : `<b>${t.rating.toFixed(1)}</b><span>/ 10 editors' score</span>`}</div>
    <p class="synopsis">${esc(t.synopsis)}</p>
    <dl class="facts">
      <div><dt>Released</dt><dd>${fmtDate(t.release)}${t.status === 'Upcoming' ? ` <span class="countdown" data-date="${t.release}"></span>` : ''}</dd></div>
      <div><dt>${t.type === 'Movie' ? 'Format' : 'Episodes'}</dt><dd>${t.type === 'Movie' ? 'Feature film' : t.episodes}</dd></div>
      ${t.director ? `<div><dt>Director</dt><dd>${esc(t.director)}</dd></div>` : ''}
      <div><dt>Network</dt><dd>${esc(t.network)}</dd></div>
      <div><dt>Genres</dt><dd>${t.genres.map(g => `<a href="../browse.html?genre=${encodeURIComponent(g)}">${esc(g)}</a>`).join(', ')}</dd></div>
      <div><dt>Where to watch</dt><dd>${esc(t.watch)}</dd></div>
    </dl>
  </div>
</article>
${gal(t, '../')}
<section class="sec"><h2>Cast</h2><div class="cast">${t.cast.map(c => { const p = P[c.person]; if (!p) return ''; return `<a class="person" href="../people/${p.slug}.html">${avatar(p, '../')}<span><b>${esc(p.name)}</b><small>${esc(c.role)} role</small></span></a>`; }).join('')}</div></section>
${ad()}
${tNews.length ? `<section class="sec"><h2>News</h2><div class="news-list">${tNews.map(n => newsItem(n, '../')).join('')}</div></section>` : ''}
${related.length ? `<section class="sec"><h2>You might also like</h2>${row(related, '../')}</section>` : ''}`
  }));
}

/* ---------- people ---------- */
for (const p of people) {
  const works = titles.filter(t => t.cast.some(c => c.person === p.slug)).sort(byDateDesc);
  write(`people/${p.slug}.html`, page({
    rel: `people/${p.slug}.html`, title: p.seoTitle || p.name, desc: p.seoDesc || `${p.name}: profile and full filmography of dramas and movies.`,
    schema: { '@context': 'https://schema.org', '@type': 'Person', name: p.name, alternateName: p.native || undefined, birthDate: p.born || undefined, nationality: p.country, jobTitle: p.job },
    body: `<article class="profile">${avatar(p, '../', 'avatar-lg')}<div>
<p class="eyebrow">${esc(p.job)} · ${esc(p.country)}</p><h1>${esc(p.name)}</h1>${p.native ? `<p class="hero-native">${esc(p.native)}</p>` : ''}
${p.born ? `<p>Born ${fmtDate(p.born)}</p>` : ''}<p class="synopsis">${esc(p.bio)}</p></div></article>
${gal(p, '../')}<section class="sec"><h2>Filmography</h2><table class="films"><thead><tr><th>Year</th><th>Title</th><th>Role</th><th>Rating</th></tr></thead><tbody>
${works.map(t => `<tr><td>${t.year}</td><td><a href="../titles/${t.slug}.html">${esc(t.title)}</a> <small>${t.type}</small></td><td>${esc(t.cast.find(c => c.person === p.slug).role)}</td><td>${t.rating ?? 'TBA'}</td></tr>`).join('')}
</tbody></table></section>${ad()}`
  }));
}

/* ---------- news ---------- */
write('news.html', page({
  rel: 'news.html', title: 'Drama & movie news', desc: 'Latest Asian drama and movie news: casting, ratings, release dates and lists.', nav: 'news',
  body: `<h1 class="page-title">News</h1><div class="news-list news-wide">${latestNews.map(n => newsItem(n, '')).join('')}</div>${ad()}`
}));
for (const n of news) {
  write(`news/${n.slug}.html`, page({
    rel: `news/${n.slug}.html`, title: n.seoTitle || n.title, desc: n.seoDesc || n.summary,
    schema: { '@context': 'https://schema.org', '@type': 'NewsArticle', headline: n.title, datePublished: n.date, publisher: { '@type': 'Organization', name: site.name } },
    body: `<article class="article"><p class="eyebrow">${esc(n.category)} · <time datetime="${n.date}">${fmtDate(n.date)}</time></p><h1>${esc(n.title)}</h1><p class="lede">${esc(n.summary)}</p>${n.image ? `<img class="article-img" src="${esc(img(n.image, '../'))}" alt="${esc(n.title)}">` : ''}
${n.body.split(/\n\n+/).map(p => `<p>${esc(p)}</p>`).join('\n')}
${gal(n, '../')}
${ad()}
${n.related.length ? `<h2>Titles in this story</h2>${row(n.related.map(s => T[s]).filter(Boolean), '../')}` : ''}</article>`
  }));
}

/* ---------- required pages for AdSense ---------- */
const prose = (rel, title, html) => write(rel, page({ rel, title, desc: `${title} – ${site.name}`, body: `<article class="article"><h1>${title}</h1>${html}</article>` }));
prose('about.html', 'About us', `<p>${esc(site.name)} is an independent guide to Asian dramas and movies. We track what is airing, what is coming next, who is in it, and how good it is.</p><p>Ratings on this site are our editors' own scores out of 10. News is written by our team with links to official sources.</p>`);
prose('contact.html', 'Contact', `<p>For corrections, advertising or anything else, email us at:</p><p class="copy-row"><code id="mail">${esc(site.contactEmail)}</code> <button class="btn btn-sm" type="button" data-copy="mail">Copy email</button></p><p>We usually reply within two working days.</p>`);
prose('privacy.html', 'Privacy Policy', `<p>Last updated: ${fmtDate(new Date().toISOString().slice(0, 10))}</p>
<h2>What we collect</h2><p>We do not ask you to create an account. Our hosting provider keeps standard server logs (IP address, browser, pages visited) for security.</p>
<h2>Advertising and cookies</h2><p>Third-party vendors, including Google, use cookies to serve ads based on your prior visits to this and other websites. Google's use of advertising cookies enables it and its partners to serve ads based on your visits. You can opt out of personalised advertising at <a href="https://www.google.com/settings/ads" rel="nofollow">Google Ads Settings</a> or <a href="https://www.aboutads.info" rel="nofollow">aboutads.info</a>.</p>
<h2>Contact</h2><p>Questions about this policy: ${esc(site.contactEmail)}</p>`);
prose('terms.html', 'Terms of use', `<p>Content on ${esc(site.name)} is for information and entertainment. Titles, names and trademarks belong to their owners. Do not copy our articles without permission and a link back.</p>`);

/* ---------- SEO files ---------- */
const urls = ['', 'browse.html', 'upcoming.html', 'news.html', 'about.html', 'contact.html', 'privacy.html', 'terms.html',
  ...titles.map(t => `titles/${t.slug}.html`), ...people.map(p => `people/${p.slug}.html`), ...news.map(n => `news/${n.slug}.html`)];
const base = site.url.replace(/\/$/, '');
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u => `  <url><loc>${base}/${u}</loc></url>`).join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nDisallow: /admin.html\nSitemap: ${base}/sitemap.xml\n`);
if (site.adsenseClient) write('ads.txt', `google.com, ${site.adsenseClient.replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n`);

/* ---------- assets, data copy, admin ---------- */
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
for (const f of ['style.css', 'app.js']) fs.copyFileSync(path.join(ASSETS, f), path.join(OUT, 'assets', f));
for (const f of ['site.json', 'titles.json', 'people.json', 'news.json']) fs.copyFileSync(path.join(DATA, f), path.join(OUT, 'data', f));
fs.copyFileSync(path.join(ROOT, 'admin.html'), path.join(OUT, 'admin.html'));
// Uploaded photos (from the admin panel) live in images/ and are published as-is
if (fs.existsSync(path.join(ROOT, 'images'))) fs.cpSync(path.join(ROOT, 'images'), path.join(OUT, 'images'), { recursive: true });
// Google Search Console / other verification files: any google*.html, BingSiteAuth.xml, ads.txt placed next to build.js
for (const f of fs.readdirSync(ROOT)) if (/^google[0-9a-z]+\.html$/i.test(f) || f === 'BingSiteAuth.xml' || f === 'ads.txt') fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
console.log(`Built ${urls.length} pages into dist/`);
