# DramaNest: apni drama aur movie website

Is folder mein aapki poori website hai. Code aur content dono aapke hain, aur ise kahin bhi host kar sakte ho.

## Folder mein kya hai

| File / folder | Kaam |
|---|---|
| `data/site.json` | Website ka naam, domain, contact email, AdSense ID |
| `data/titles.json` | Saari dramas aur movies (rating, cast, episodes, release date) |
| `data/people.json` | Actors aur actresses |
| `data/news.json` | News articles |
| `build.js` | Data se saare pages banata hai (`node build.js`) |
| `assets/` | Design (CSS) aur search/filter (JS) |
| `admin.html` | Admin panel jisse titles aur news add/edit karte ho |
| `dist/` | Taiyaar website, yahi live hoti hai |

Abhi saara content **sample** hai: titles, actors aur news sab kaalpanik hain. Inhe apne asli content se badalna zaroori hai.

## 24/7 live kaise karein (free)

1. **GitHub account banao** (github.com) aur ek naya repository banao, jaise `dramanest`. Is folder ki saari files usme upload kar do.
2. **Netlify par jao** (netlify.com) aur GitHub se login karo. "Add new site", phir "Import from GitHub" chuno aur apna repo select karo.
   - Build command: `node build.js`
   - Publish directory: `dist`
   (Ye settings `netlify.toml` mein pehle se likhi hain.)
3. 1–2 minute mein site live ho jaayegi, jaise `dramanest.netlify.app`. Ye 24/7 chalti hai.
4. **Apna domain kharido** (jaise `yourname.com`, saal ka lagbhag ₹800–1000) Namecheap, GoDaddy ya Hostinger se, aur Netlify ki "Domain settings" mein jod do. AdSense approval ke liye apna domain hona achha rehta hai.
5. `data/site.json` mein `url` ko apne domain se badal do.

Cloudflare Pages ya Vercel par bhi yahi settings kaam karti hain.

## Google par kaise aaye

1. **Google Search Console** (search.google.com/search-console) mein apna domain add karo aur verify karo.
2. "Sitemaps" mein `sitemap.xml` submit karo. Ye file har build par apne aap ban jaati hai.
3. Har drama, movie aur actor ka page alag hai, aur usme Google ke liye structured data (schema) laga hua hai.

## Paise kaise kamaayein (Google AdSense)

1. Pehle 20–30 achhe, **apne likhe hue** pages daalo (reviews, news, lists). Copy kiya hua content AdSense reject kar deta hai.
2. adsense.google.com par apply karo. About, Contact aur Privacy Policy pages pehle se bane hue hain.
3. Approval milne par apni ID (`ca-pub-xxxxxxxx`) `data/site.json` ke `adsenseClient` mein daalo, aur `showAdPlaceholders` ko `false` kar do. Ads aur `ads.txt` apne aap lag jaayenge.

## Naya content kaise daalein

**Aasaan tarika:** apni live site par `yourdomain.com/admin.html` kholo, title ya news add karo, "Download JSON" dabao, aur download hui file GitHub ke `data/` folder mein replace kar do. Netlify 1–2 minute mein site update kar dega.

**Seedha tarika:** GitHub par hi `data/titles.json` ya `data/news.json` edit karke save karo.

Poster image ke liye `poster` field mein image ka link daalo. Agar khaali chhodoge to rangin poster apne aap banega.

## Zaroori baatein

- **Copyright:** dusri websites (jaise MyDramaList) se synopsis, reviews, ratings ya photos copy mat karo. Isse AdSense ban aur copyright notice dono aa sakte hain. Official posters sirf press kit ya licensed source se lo, warna generated poster use karo.
- **Ratings:** ye aapke editors ka score hai. Users ki rating, login aur comments ke liye baad mein backend (jaise Firebase ya Supabase) jodna padega.
- `admin.html` Google par index nahi hota, par kisi ko pata ho to khul sakta hai. Isme koi password ya secret mat rakhna. Asli badlav sirf aapke GitHub account se hi hota hai.
