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
const site = read('site.json'), titles = read('titles.json'), people = read('people.json'), news = read('news.json'), ratings = fs.existsSync(path.join(DATA, 'ratings.json')) ? read('ratings.json') : [];

const { poster, card, ad, page, rating, newsItem, titlePage, personPage, newsPage, byDateDesc, P } = makeRenderer({ site, titles, people, news, ratings });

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
const upcomingGroup = t => {
  if (t.type === 'Movie') return 'Others';
  const explicit = String(t.upcomingCategory || '').toLowerCase();
  if (explicit.includes('k-drama') || explicit === 'k') return 'K-Drama';
  if (explicit.includes('c-drama') || explicit === 'c') return 'C-Drama';
  if (explicit === 'others' || explicit === 'other') return 'Others';
  const country = String(t.country || '').toLowerCase();
  if (country.includes('korea')) return 'K-Drama';
  if (country.includes('china')) return 'C-Drama';
  return 'Others';
};
const upcomingSections = ['K-Drama', 'C-Drama', 'Others'].map(group => {
  const items = upcoming.filter(t => upcomingGroup(t) === group);
  return `<section class="sec"><div class="sec-head"><h2>${group === 'Others' ? 'Other Upcoming Dramas' : 'Upcoming ' + group + 's'}</h2><span class="meta">${items.length} titles</span></div>${items.length ? `<div class="up-grid">${items.map(t => `<a class="up-card" href="titles/${t.slug}.html">${poster(t, '')}<div><time datetime="${t.release}">${fmtDate(t.release)}</time><h3>${esc(t.title)}</h3><p class="meta">${esc(t.country)} · ${t.type} · ${esc(t.network)}</p><span class="countdown" data-date="${t.release}"></span></div></a>`).join('')}</div>` : '<p class="empty">No upcoming titles yet.</p>'}</section>`;
}).join('');
write('upcoming.html', page({
  rel: 'upcoming.html', title: 'Upcoming dramas & movies', desc: 'Upcoming Korean, Chinese and other Asian dramas and movies, grouped by category.', nav: 'upcoming',
  body: `<h1 class="page-title">Upcoming Releases</h1><p class="lede">Explore upcoming Korean dramas, Chinese dramas and other releases.</p>${upcomingSections}${ad()}`
}));

/* ---------- title / person / news pages (shared renderer) ---------- */
for (const t of titles) write(`titles/${t.slug}.html`, titlePage(t));
for (const p of people) write(`people/${p.slug}.html`, personPage(p));
for (const n of news) write(`news/${n.slug}.html`, newsPage(n));
for (const r of ratings) write(`ratings/${r.slug}.html`, makeRenderer({ site, titles, people, news, ratings }).ratingPage(r));

/* ---------- ratings index ---------- */
const ratingReports = [...ratings].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
write('ratings.html', page({
  rel: 'ratings.html', title: 'TV drama episode ratings', desc: 'Episode-by-episode nationwide and Seoul television ratings reports.', nav: 'ratings',
  body: `<h1 class="page-title">Drama Ratings</h1>
<p class="lede">Episode ratings by Nationwide and Seoul audience measurements.</p>
<div class="news-list news-wide">${ratingReports.map(r => `<article class="article"><p class="eyebrow">${fmtDate(r.date)}</p><h2><a href="ratings/${esc(r.slug)}">${esc(r.title)}</a></h2>${r.summary ? `<p class="lede">${esc(r.summary)}</p>` : ''}<div style="overflow-x:auto"><table class="films"><thead><tr><th>Drama</th><th>Episode</th><th>Nationwide Rating</th><th>Seoul Rating</th></tr></thead><tbody>${(r.episodes || []).map(e => `<tr><td>${esc(e.drama)}</td><td>${esc(e.episode)}</td><td>${esc(e.nationwide)}%</td><td>${esc(e.seoul)}%</td></tr>`).join('')}</tbody></table></div>${r.image ? `<img class="article-img" src="${esc(r.image)}" alt="${esc(r.title)} ratings chart" loading="lazy">` : ''}</article>`).join('')}</div>
${ratingReports.length ? '' : '<p class="empty">No ratings reports published yet.</p>'}${ad()}`
}));

/* ---------- news index ---------- */
write('news.html', page({
  rel: 'news.html', title: 'Drama & movie news', desc: 'Latest Asian drama and movie news: casting, ratings, release dates and lists.', nav: 'news',
  body: `<h1 class="page-title">News</h1><div class="news-list news-wide">${latestNews.map(n => newsItem(n, '')).join('')}</div>${ad()}`
}));

/* ---------- required pages for AdSense ---------- */
const prose = (rel, title, html) => write(rel, page({ rel, title, desc: `${title} – ${site.name}`, body: `<article class="article"><h1>${title}</h1>${html}</article>` }));
prose('about.html', 'About us', `<p>${esc(site.name)} is an independent guide to Asian dramas and movies, created for viewers who want a simple place to discover what to watch next. The site brings together drama and movie listings, cast information, release dates, ratings, and entertainment news.</p><p>You can browse titles by format, country, genre, status, or rating. The upcoming section follows titles marked as upcoming in our catalogue, while individual title pages collect available details such as cast, network, genres, episode count, and viewing information.</p><h2>How we present information</h2><p>Entertainment schedules and casting reports can change. We aim to make the status of a title clear and to distinguish confirmed information from details that are still reported or awaiting an official announcement. When a date, platform, or cast detail is not available, it should be treated as unconfirmed rather than assumed.</p><p>Ratings shown on this site are editorial scores out of 10; they are not official broadcaster, platform, or award ratings. They are intended as a quick guide and should be considered alongside your own preferences.</p><h2>Our coverage</h2><p>Our focus includes Korean, Chinese, Japanese, Thai, and other Asian dramas and movies. We want the listings to be easy to read on mobile devices and useful both to regular drama fans and to viewers exploring a new genre or country.</p><p>If you spot an incorrect title, cast credit, date, or other detail, please contact us so it can be reviewed.</p>`);
prose('contact.html', 'Contact', `<p>For corrections, advertising or anything else, email us at:</p><p class="copy-row"><code id="mail">${esc(site.contactEmail)}</code> <button class="btn btn-sm" type="button" data-copy="mail">Copy email</button></p><p>We usually reply within two working days.</p>`);
prose('privacy.html', 'Privacy Policy', `<p>Last updated: ${fmtDate(new Date().toISOString().slice(0, 10))}</p><p>This policy explains what information may be handled when you visit ${esc(site.name)} and how to contact us with a privacy question.</p>\n<h2>Information handled by the website</h2><p>You do not need to create an account to browse this site. The website does not currently provide visitor accounts or a public comment system. Like most websites, the hosting platform may process basic technical request information, such as the requested page, browser details, approximate network information, and timestamps, to deliver the site, maintain security, and investigate errors.</p>\n<h2>Cookies and analytics</h2><p>We do not ask visitors to create an account or submit personal profile information to browse this site. We use Google Analytics 4 to understand how visitors use the website, including page views, general device and browser information, approximate location, and traffic sources. Google Analytics may use cookies or similar technologies to collect usage information and process it on our behalf. We use these aggregated reports to understand site performance and improve the website. For details about Google's data practices and available controls, see <a href="https://policies.google.com/privacy" rel="noopener noreferrer">Google's Privacy Policy</a>.</p><p>Our hosting and security provider may also process technical request information, such as requested URLs, timestamps, and network details, to deliver the site and protect it from abuse. We do not use this information to identify individual visitors.</p>\n<h2>External websites</h2><p>Pages may link to third-party websites for reference or convenience. We do not control their content or privacy practices. Please review the privacy policy of any external service you choose to visit.</p>\n<h2>Data requests and contact</h2><p>For questions about this policy or a privacy-related request, contact us at ${esc(site.contactEmail)}. Please do not send passwords, payment details, or other sensitive information by email.</p>`);
prose('terms.html', 'Terms of use', `<p>By using ${esc(site.name)}, you agree to use the website lawfully and in a way that does not interfere with other visitors or the operation of the service.</p>\n<h2>Information and editorial content</h2><p>The site provides entertainment information about Asian dramas and movies, including cast listings, release schedules, ratings, and news. Details can change and may contain errors or omissions. Release dates, availability, casting, and programme information should be checked with the relevant broadcaster, distributor, or streaming service before you rely on them.</p>\n<h2>Ratings and recommendations</h2><p>Any ratings identified as editorial scores are opinions for general guidance. They are not official ratings, professional advice, or a guarantee that a title will suit every viewer.</p>\n<h2>Copyright and trademarks</h2><p>Names, titles, logos, images, and trademarks belong to their respective owners unless otherwise stated. Original text published by ${esc(site.name)} may not be republished in full without permission. If you believe material on this site infringes your rights, contact us with details so the matter can be reviewed.</p>\n<h2>External links and availability</h2><p>Links to external websites are provided for convenience. We do not control their availability, content, or terms. We may update, correct, or remove website content at any time.</p>\n<h2>Contact</h2><p>Questions about these terms can be sent to ${esc(site.contactEmail)}.</p>`);

/* ---------- SEO files ---------- */
const isPlaceholder = value => /sample (?:profile|synopsis|article|list)|replace with (?:a real|real|your own)|fictional actor/i.test(String(value || ''));
const urls = [...new Set(['', 'browse.html', 'upcoming.html', 'ratings.html', 'news.html', 'about.html', 'contact.html', 'privacy.html', 'terms.html',
  ...titles.filter(t => !isPlaceholder(t.synopsis)).map(t => `titles/${t.slug}.html`),
  ...people.filter(p => !isPlaceholder(p.bio)).map(p => `people/${p.slug}.html`),
  ...news.filter(n => !isPlaceholder(n.body) && !isPlaceholder(n.summary)).map(n => `news/${n.slug}.html`),
  ...ratings.map(r => `ratings/${r.slug}.html`)])];
const base = site.url.replace(/\/$/, '');
const canonicalPath = u => u ? u.replace(/\.html$/, '') : '';
const xmlEsc = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
const sitemapEntries = urls.map(u => {
  const loc = `${base}/${canonicalPath(u)}`;
  return `  <url>\n    <loc>${xmlEsc(loc)}</loc>\n  </url>`;
});
write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries.join('\n')}\n</urlset>\n`);
write('robots.txt', `User-agent: *\nDisallow: /admin.html\nDisallow: /admin\nDisallow: /api/\nSitemap: ${base}/sitemap.xml\n`);
if (site.adsenseClient) write('ads.txt', `google.com, ${site.adsenseClient.replace('ca-', '')}, DIRECT, f08c47fec0942fa0\n`);

/* ---------- assets, data copy, admin ---------- */
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'data'), { recursive: true });
for (const f of ['style.css', 'app.js', 'admin-core.js']) fs.copyFileSync(path.join(ASSETS, f), path.join(OUT, 'assets', f));
for (const f of ['dramaupdates-logo.svg', 'favicon.svg', 'dramaupdates-logo.webp', 'dramaupdates-logo.png', 'dramaupdates-logo.webp']) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
for (const f of ['site.json', 'titles.json', 'people.json', 'news.json']) fs.copyFileSync(path.join(DATA, f), path.join(OUT, 'data', f));
fs.copyFileSync(path.join(ROOT, 'admin.html'), path.join(OUT, 'admin.html'));
// Uploaded photos (from the admin panel) live in images/ and are published as-is
if (fs.existsSync(path.join(ROOT, 'images'))) fs.cpSync(path.join(ROOT, 'images'), path.join(OUT, 'images'), { recursive: true });
// Google Search Console / other verification files: any google*.html, BingSiteAuth.xml, ads.txt placed next to build.js
for (const f of fs.readdirSync(ROOT)) if (/^google[0-9a-z]+\.html$/i.test(f) || f === 'BingSiteAuth.xml' || f === 'ads.txt') fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
console.log(`Built ${urls.length} pages into dist/`);
