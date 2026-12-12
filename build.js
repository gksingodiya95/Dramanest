// DramaNest static site generator. Run: node build.js  -> output in ./dist
// Edit the files in ./data, run again, and upload ./dist (Cloudflare Workers / Netlify do this for you).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRenderer, esc, fmtDate } from './lib/render.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(ROOT, 'dist');
// Works with files in data/ and assets/ folders, or with every file side by side in one folder (easy phone upload).
const DATA = fs.existsSync(path.join(ROOT, 'data', 'site.json')) ? path.join(ROOT, 'data') : ROOT;
const ASSETS = fs.existsSync(path.join(ROOT, 'assets', 'style.css')) ? path.join(ROOT, 'assets') : ROOT;
const read = f => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));
const site = read('site.json'), titles = read('titles.json'), people = read('people.json'), news = read('news.json');

const { poster, card, ad, page, rating, newsItem, titlePage, personPage, newsPage, byDateDesc, P } = makeRenderer({ site, titles, people, news });

fs.rmSync(OUT, { recursive: true, force: true });
function write(rel, html) { const f = path.join(OUT, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); }

/* ---------- home ---------- */
const airing = titles.filter(t => t.status === 'Airing');
const upcoming = titles.filter(t => t.status === 'Upcoming').sort((a, b) => a.release.localeCompare(b.release));
const topRated = titles.filter(t => t.rating != null).sort((a, b) => b.rating - a.rating);
const latestNews = [...news].sort(byDateDesc);
const F = { ...(titles.find(t => t.slug === site.featured) || topRated[0] || titles[0]) };
const row = (list, r) => `<div class="row">${list.map(t => card(t, r)).join('')}</div>`;

write('index.html', page({
  rel: 'index.html', desc: site.tagline,
  schema: { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: site.url, potentialAction: { '@type': 'SearchAction', target: site.url + '/browse.html?q={q}', 'query-input': 'required name=q' } },
  body: `${titles[0] ? `<section class="hero" style="--h:${F.hue}">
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

/* ---------- title / person / news pages (shared renderer) ---------- */
for (const t of titles) write(`titles/${t.slug}.html`, titlePage(t));
for (const p of people) write(`people/${p.slug}.html`, personPage(p));
for (const n of news) write(`news/${n.slug}.html`, newsPage(n));

/* ---------- news index ---------- */
write('news.html', page({
  rel: 'news.html', title: 'Drama & movie news', desc: 'Latest Asian drama and movie news: casting, ratings, release dates and lists.', nav: 'news',
  body: `<h1 class="page-title">News</h1><div class="news-list news-wide">${latestNews.map(n => newsItem(n, '')).join('')}</div>${ad()}`
}));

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
write('robots.txt', `User-agent: *\nDisallow: /admin.html\nDisallow: /admin\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`);
if (site.adsenseClient) write('ads.txt', `google.com, ${site.adsenseClient.replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n`);

/* ---------- assets, data copy, admin ---------- */
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
for (const f of ['style.css', 'app.js', 'admin-core.js']) fs.copyFileSync(path.join(ASSETS, f), path.join(OUT, 'assets', f));
for (const f of ['dramaupdates-logo.svg', 'favicon.svg', 'dramaupdates-logo.webp']) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
for (const f of ['site.json', 'titles.json', 'people.json', 'news.json']) fs.copyFileSync(path.join(DATA, f), path.join(OUT, 'data', f));
fs.copyFileSync(path.join(ROOT, 'admin.html'), path.join(OUT, 'admin.html'));
// Uploaded photos (from the admin panel) live in images/ and are published as-is
if (fs.existsSync(path.join(ROOT, 'images'))) fs.cpSync(path.join(ROOT, 'images'), path.join(OUT, 'images'), { recursive: true });
// Google Search Console / other verification files: any google*.html, BingSiteAuth.xml, ads.txt placed next to build.js
for (const f of fs.readdirSync(ROOT)) if (/^google[0-9a-z]+\.html$/i.test(f) || f === 'BingSiteAuth.xml' || f === 'ads.txt') fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
console.log(`Built ${urls.length} pages into dist/`);
