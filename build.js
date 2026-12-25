// DramaNest static site generator. Run: node build.js  -> output in ./dist
// Edit the files in ./data, run again, and upload ./dist (Cloudflare Workers / Netlify do this for you).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeRenderer, esc, fmtDate, isISODate, ratingSummary, uniqueEpisodes } from './lib/render.mjs';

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
// Keep dated releases in Upcoming only until their listed release window has passed.
const releaseDate = value => {
  const s = String(value || '').trim();
  if (!s) return null;
  const iso = s.match(/\b(20\d{2}-\d{2}-\d{2})\b/);
  if (iso) return new Date(iso[1] + 'T00:00:00Z');
  const dates = [...s.matchAll(/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2},?\s+20\d{2}\b/gi)];
  if (dates.length) return new Date(dates[dates.length - 1][0].replace(/(\d),(\s*20)/, '$1$2') + ' UTC');
  const dayMonth = s.match(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+(20\d{2})\b/i);
  if (dayMonth) return new Date(dayMonth[1] + ' ' + dayMonth[2] + ' ' + dayMonth[3] + ' UTC');
  return null;
};
const todayUTC = new Date();
todayUTC.setUTCHours(0, 0, 0, 0);
const upcoming = titles.filter(t => {
  if (t.status !== 'Upcoming') return false;
  const endOrRelease = releaseDate(t.release);
  return !endOrRelease || endOrRelease >= todayUTC;
}).sort((a, b) => a.release.localeCompare(b.release));
const topRated = titles.filter(t => t.rating != null).sort((a, b) => b.rating - a.rating);
const latestNews = [...news].sort(byDateDesc);
const F = { ...(titles.find(t => t.slug === site.featured) || topRated[0] || titles[0]) };
const row = (list, r) => `<div class="row">${list.map(t => card(t, r)).join('')}</div>`;

write('index.html', page({
  rel: 'index.html', title: 'Asian Dramas, Movies & News', desc: 'Discover Asian dramas and movies, upcoming Korean and Chinese releases, actor profiles, episode ratings and entertainment news on DramaUpdates.',
  schema: { '@context': 'https://schema.org', '@type': 'WebSite', name: site.name, url: site.url, potentialAction: { '@type': 'SearchAction', target: site.url + '/browse.html?q={q}', 'query-input': 'required name=q' } },
  body: `${titles[0] ? `<section class="hero" style="--h:${F.hue}">
  <div class="hero-text"><p class="eyebrow">${F.status === 'Airing' ? 'Now airing' : 'Featured'}</p>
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
  <ol class="up-list">${upcoming.map(t => `<li><a href="titles/${t.slug}.html">${poster(t, '', 'up-poster')}<span class="up-date">${fmtDate(t.release)}</span><span class="up-title">${esc(t.title)}</span><span class="up-meta">${esc(t.country)} · ${t.type}</span>${isISODate(t.release) ? `<span class="countdown" data-date="${esc(t.release)}"></span>` : ""}</a></li>`).join('')}</ol></div>
  <div class="sec"><div class="sec-head"><h2>Latest news</h2><a href="news.html">All news</a></div>
  <div class="news-list">${latestNews.slice(0, 4).map((n, i) => newsItem(n, '', i === 0)).join('')}</div></div>
</section>`
}));

/* ---------- browse: searchable, filterable catalogue ---------- */
const values = key => [...new Set(titles.flatMap(t => key === 'genre' ? (t.genres || []) : [t[key]]).filter(Boolean))].sort((a,b) => String(a).localeCompare(String(b)));
const optionList = (items, label) => `<option value="">All ${label}</option>${items.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('')}`;
const browseItems = [...titles].sort(byDateDesc);
write('browse.html', page({
  rel: 'browse.html', title: 'Browse dramas & movies', desc: 'Explore and filter Asian dramas and movies by title, country, genre, format, status and rating.', nav: 'browse',
  body: `<h1 class="page-title">Explore Dramas &amp; Movies</h1>
<p class="lede">Find titles by name, country, genre, type or release status.</p>
<form class="filters" id="filters" role="search">
<label>Search<input id="f-q" type="search" placeholder="Title, actor or keyword" autocomplete="off"></label>
<label>Type<select id="f-type">${optionList(values('type'),'types')}</select></label>
<label>Country<select id="f-country">${optionList(values('country'),'countries')}</select></label>
<label>Genre<select id="f-genre">${optionList(values('genre'),'genres')}</select></label>
<label>Status<select id="f-status">${optionList(values('status'),'statuses')}</select></label>
<label>Sort<select id="f-sort"><option value="newest">Newest</option><option value="rating">Highest rated</option><option value="az">A–Z</option></select></label>
</form>
<p class="count" id="count" aria-live="polite">${browseItems.length} titles</p>
<h2 class="sr">Available titles</h2>
<div class="grid" id="results">${browseItems.map(t => {
  const searchable = [t.title,t.native,...(t.alsoKnownAs||[]),...(t.cast||[]).flatMap(c=>[c.name,c.character]),...(t.castDetails||[]).flatMap(c=>[c.name,c.character])].filter(Boolean).join(' ');
  const data = {title:t.title,native:t.native||'',searchable,country:t.country,type:t.type,status:t.status,genres:t.genres||[],rating:t.rating,release:t.release||''};
  return `<div data-item="${esc(JSON.stringify(data))}">${card(t,'')}</div>`;
}).join('')}</div>
<p class="empty" id="empty" hidden>No titles match these filters. Try changing your search.</p>${ad()}`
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
  return `<section class="sec"><div class="sec-head"><h2>${group === 'Others' ? 'Other Upcoming Dramas' : 'Upcoming ' + group + 's'}</h2><span class="meta">${items.length} titles</span></div>${items.length ? `<div class="up-grid">${items.map(t => `<a class="up-card" href="titles/${t.slug}.html">${poster(t, '')}<div><span>${fmtDate(t.release)}</span><h3>${esc(t.title)}</h3><p class="meta">${esc(t.country)} · ${t.type} · ${esc(t.network)}</p>${isISODate(t.release) ? `<span class="countdown" data-date="${esc(t.release)}"></span>` : ""}</div></a>`).join('')}</div>` : '<p class="empty">No upcoming titles yet.</p>'}</section>`;
}).join('');
write('upcoming.html', page({
  rel: 'upcoming.html', title: 'Upcoming dramas & movies', desc: 'Browse upcoming Korean and Chinese dramas for 2026 and 2027, with release dates, casts, genres and the latest Asian drama announcements.', nav: 'upcoming',
  body: `<h1 class="page-title">Upcoming Releases</h1><p class="lede">Explore upcoming Korean dramas, Chinese dramas and other releases.</p>${upcomingSections}${ad()}`
}));

/* ---------- people directory ---------- */
const peopleSorted = [...people].sort((a,b) => a.name.localeCompare(b.name));
write('people.html', page({
  rel: 'people.html', title: 'Actors & People', desc: 'Explore Asian drama and movie actors and entertainment professionals.', nav: 'actors',
  body: `<h1 class="page-title">Actors &amp; People</h1><p class="lede">Browse cast members and their available profiles.</p>
<div class="cast cast-photo-grid">${peopleSorted.map(p => `<a class="person person-photo" href="people/${esc(p.slug)}.html">${makeRenderer({site,titles,people,news,ratings}).avatar(p,'') }<span><b>${esc(p.name)}</b><small>${esc(p.job||'Cast & crew')} · ${esc(p.country||'')}</small></span></a>`).join('')}</div>
${people.length ? '' : '<p class="empty">People profiles will appear here as the database grows.</p>'}`
}));

/* ---------- title / person / news pages (shared renderer) ---------- */
for (const t of titles) write(`titles/${t.slug}.html`, titlePage(t));
for (const p of people) write(`people/${p.slug}.html`, personPage(p));
for (const n of news) write(`news/${n.slug}.html`, newsPage(n));
for (const r of ratings) write(`ratings/${r.slug}.html`, makeRenderer({ site, titles, people, news, ratings }).ratingPage(r));

/* ---------- ratings index ---------- */
const ratingReports = [...ratings].sort((a, b) => (b.date || '').localeCompare(a.date || ''));
write('ratings.html', page({
  rel: 'ratings.html', title: 'TV drama episode ratings', desc: 'Explore Korean TV drama ratings by episode, including nationwide and Seoul figures, with dated reports and viewership trends.', nav: 'ratings',
  body: `<h1 class="page-title">Drama Ratings</h1>

<div class="news-list news-wide">${ratingReports.map(r => `<article class="article"><p class="eyebrow">${fmtDate(r.date)}</p><h2><a href="ratings/${esc(r.slug)}">${esc(r.title)}</a></h2>${r.image ? `<a href="ratings/${esc(r.slug)}"><img class="article-img" src="${esc(r.image)}" alt="${esc(r.title)} ratings chart" loading="lazy"></a>` : ''}<div style="overflow-x:auto"><table class="films"><thead><tr><th>Drama</th><th>Episode</th><th>Nationwide Rating</th><th>Seoul Rating</th></tr></thead><tbody>${uniqueEpisodes(r.episodes).map(e => `<tr><td>${esc(e.drama)}</td><td>${esc(e.episode)}</td><td>${esc(e.nationwide)}%</td><td>${esc(e.seoul)}%</td></tr>`).join('')}</tbody></table></div>${ratingSummary(r.summary)}</article>`).join('')}</div>
${ratingReports.length ? '' : '<p class="empty">No ratings reports published yet.</p>'}${ad()}`
}));

/* ---------- news index ---------- */
write('news.html', page({
  rel: 'news.html', title: 'Drama & movie news', desc: 'Latest Asian drama and movie news: casting, ratings, release dates and lists.', nav: 'news',
  body: `<h1 class="page-title">News</h1><h2 class="sr">Latest stories</h2><div class="news-list news-wide">${latestNews.map((n, i) => newsItem(n, '', i === 0)).join('')}</div>${ad()}`
}));

/* ---------- required pages for AdSense ---------- */
const pageDescriptions = { 'About us': 'Learn about DramaUpdates, an independent guide to Asian dramas, movies, actor profiles, release information, ratings and entertainment news.', 'Contact': 'Contact the DramaUpdates team for corrections, feedback, content questions, partnerships or help with information published on our website.', 'Privacy Policy': 'Read the DramaUpdates Privacy Policy to understand what information the website collects, how it is used and the choices available to visitors.', 'Terms of use': 'Review the DramaUpdates website terms, content-use conditions, visitor responsibilities and important information about our entertainment listings.' };
const prose = (rel, title, html) => write(rel, page({ rel, title, desc: pageDescriptions[title] || `${title} information and website details from DramaUpdates.`, body: `<article class="article"><h1>${title}</h1>${html}</article>` }));
prose('about.html', 'About us', `<p>${esc(site.name)} is an independent guide to Asian dramas and movies, created for viewers who want a simple place to discover what to watch next. The site brings together drama and movie listings, cast information, release dates, ratings, and entertainment news.</p><p>You can browse titles by format, country, genre, status, or rating. The upcoming section follows titles marked as upcoming in our catalogue, while individual title pages collect available details such as cast, network, genres, episode count, and viewing information.</p><h2>How we present information</h2><p>Entertainment schedules and casting reports can change. We aim to make the status of a title clear and to distinguish confirmed information from details that are still reported or awaiting an official announcement. When a date, platform, or cast detail is not available, it should be treated as unconfirmed rather than assumed.</p><p>Ratings shown on this site are editorial scores out of 10; they are not official broadcaster, platform, or award ratings. They are intended as a quick guide and should be considered alongside your own preferences.</p><h2>Our coverage</h2><p>Our focus includes Korean, Chinese, Japanese, Thai, and other Asian dramas and movies. We want the listings to be easy to read on mobile devices and useful both to regular drama fans and to viewers exploring a new genre or country.</p><p>If you spot an incorrect title, cast credit, date, or other detail, please contact us so it can be reviewed.</p>`);
prose('contact.html', 'Contact', `<p>Have a correction, question, or business enquiry for DramaUpdates? Contact our team by email and include enough detail for us to review your message.</p><h2>Corrections and updates</h2><p>If you spot an incorrect drama title, cast credit, character name, release date, episode count, rating, or news detail, please send the page URL and explain what should be corrected. Where possible, include a link to an official announcement, broadcaster, streaming platform, or other reliable source so we can verify the information.</p><h2>General enquiries and partnerships</h2><p>For questions about our coverage, feedback about the website, advertising, or potential partnerships, use the same contact address. Please describe your enquiry clearly and include any relevant links.</p><h2>Email</h2><p class="copy-row"><code id="mail">${esc(site.contactEmail)}</code> <button class="btn btn-sm" type="button" data-copy="mail">Copy email</button></p><p>We review incoming messages and respond when a reply or follow-up is needed. Please do not send passwords, payment information, or other sensitive personal details.</p>`);
prose('privacy.html', 'Privacy Policy', `<p>Last updated: ${fmtDate(new Date().toISOString().slice(0, 10))}</p><p>This policy explains what information may be handled when you visit ${esc(site.name)} and how to contact us with a privacy question.</p>\n<h2>Information handled by the website</h2><p>You do not need to create an account to browse this site. The website does not currently provide visitor accounts or a public comment system. Like most websites, the hosting platform may process basic technical request information, such as the requested page, browser details, approximate network information, and timestamps, to deliver the site, maintain security, and investigate errors.</p>\n<h2>Cookies and analytics</h2><p>We do not ask visitors to create an account or submit personal profile information to browse this site. We use Google Analytics 4 to understand how visitors use the website, including page views, general device and browser information, approximate location, and traffic sources. Google Analytics may use cookies or similar technologies to collect usage information and process it on our behalf. We use these aggregated reports to understand site performance and improve the website. For details about Google's data practices and available controls, see <a href="https://policies.google.com/privacy" rel="noopener noreferrer">Google's Privacy Policy</a>.</p><p>Our hosting and security provider may also process technical request information, such as requested URLs, timestamps, and network details, to deliver the site and protect it from abuse. We do not use this information to identify individual visitors.</p>\n<h2>External websites</h2><p>Pages may link to third-party websites for reference or convenience. We do not control their content or privacy practices. Please review the privacy policy of any external service you choose to visit.</p>\n<h2>Data requests and contact</h2><p>For questions about this policy or a privacy-related request, contact us at ${esc(site.contactEmail)}. Please do not send passwords, payment details, or other sensitive information by email.</p>`);
prose('terms.html', 'Terms of use', `<p>By using ${esc(site.name)}, you agree to use the website lawfully and in a way that does not interfere with other visitors or the operation of the service.</p>\n<h2>Information and editorial content</h2><p>The site provides entertainment information about Asian dramas and movies, including cast listings, release schedules, ratings, and news. Details can change and may contain errors or omissions. Release dates, availability, casting, and programme information should be checked with the relevant broadcaster, distributor, or streaming service before you rely on them.</p>\n<h2>Ratings and recommendations</h2><p>Any ratings identified as editorial scores are opinions for general guidance. They are not official ratings, professional advice, or a guarantee that a title will suit every viewer.</p>\n<h2>Copyright and trademarks</h2><p>Names, titles, logos, images, and trademarks belong to their respective owners unless otherwise stated. Original text published by ${esc(site.name)} may not be republished in full without permission. If you believe material on this site infringes your rights, contact us with details so the matter can be reviewed.</p>\n<h2>External links and availability</h2><p>Links to external websites are provided for convenience. We do not control their availability, content, or terms. We may update, correct, or remove website content at any time.</p>\n<h2>Contact</h2><p>Questions about these terms can be sent to ${esc(site.contactEmail)}.</p>`);

/* ---------- SEO files ---------- */
const isPlaceholder = value => /sample (?:profile|synopsis|article|list)|replace with (?:a real|real|your own)|fictional actor/i.test(String(value || ''));
const urls = [...new Set(['', 'browse.html', 'upcoming.html', 'ratings.html', 'news.html', 'about.html', 'contact.html', 'privacy.html', 'terms.html',
  ...titles.filter(t => !isPlaceholder(t.synopsis)).map(t => `titles/${t.slug}.html`),
  ...people.filter(p => !isPlaceholder(p.bio) && (String(p.bio || '').trim() || titles.some(t => (t.cast || []).some(c => c.person === p.slug)))).map(p => `people/${p.slug}.html`),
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
for (const f of ['style.css', 'app.js', 'admin-core.js', 'admin-core-v6.js']) fs.copyFileSync(path.join(ASSETS, f), path.join(OUT, 'assets', f));
for (const f of ['dramaupdates-logo.svg', 'favicon.svg', 'dramaupdates-logo.webp', 'dramaupdates-logo.png', 'dramaupdates-logo.webp']) fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
for (const f of ['site.json', 'titles.json', 'people.json', 'news.json']) fs.copyFileSync(path.join(DATA, f), path.join(OUT, 'data', f));
fs.copyFileSync(path.join(ROOT, 'admin.html'), path.join(OUT, 'admin.html'));
// Uploaded photos (from the admin panel) live in images/ and are published as-is
if (fs.existsSync(path.join(ROOT, 'images'))) fs.cpSync(path.join(ROOT, 'images'), path.join(OUT, 'images'), { recursive: true });
// Google Search Console / other verification files: any google*.html, BingSiteAuth.xml, ads.txt placed next to build.js
for (const f of fs.readdirSync(ROOT)) if (/^google[0-9a-z]+\.html$/i.test(f) || f === 'BingSiteAuth.xml' || f === 'ads.txt' || f === '9bc9eb0706754f9bb8ebba6945798a75.txt') fs.copyFileSync(path.join(ROOT, f), path.join(OUT, f));
console.log(`Built ${urls.length} pages into dist/`);
