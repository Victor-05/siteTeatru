#!/usr/bin/env node
// Construiește site-ul static al Teatrului Coquette din fișierele din data/ și src/pagini/.
// Rulare:  node tools/build.mjs            (fără dependențe, Node 18+)
// Opțional: BUILD_DATE=2027-01-01 node tools/build.mjs  (pentru a simula altă dată)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { esc, upcoming, eventList, dateList, longDate, parts } from '../js/program.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = (p) => JSON.parse(rd(p));
const exists = (p) => fs.existsSync(path.join(ROOT, p));

const site = json('data/site.json');
const { spectacole, arhiva_afise: afise = [] } = json('data/spectacole.json');
const program = json('data/program.json');
const alts = exists('data/imagini.json') ? json('data/imagini.json') : {};

const TODAY = process.env.BUILD_DATE || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
const EVENTS = upcoming(program.evenimente, TODAY);
const BASE = site.url.replace(/\/$/, '');
const written = [];

/* ------------------------------------------------------------------ utilitare */
function out(rel, html) {
  const f = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.writeFileSync(f, html);
  written.push(rel);
}

/** Dimensiunile unei imagini JPEG/PNG (pentru width/height și evitarea salturilor de layout). */
const sizeCache = new Map();
function imgSize(rel) {
  if (sizeCache.has(rel)) return sizeCache.get(rel);
  let r = null;
  try {
    const b = fs.readFileSync(path.join(ROOT, rel));
    if (b[0] === 0x89 && b[1] === 0x50) r = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    else {
      let i = 2;
      while (i < b.length) {
        if (b[i] !== 0xff) { i++; continue; }
        const m = b[i + 1];
        const len = b.readUInt16BE(i + 2);
        if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { r = { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) }; break; }
        i += 2 + len;
      }
    }
  } catch { /* lipsește */ }
  sizeCache.set(rel, r);
  return r;
}
function img(rel, alt, root, { cls = '', lazy = true, sizes = '', w, h, fetchpriority } = {}) {
  const s = imgSize(rel) || {};
  const W = w || s.w; const H = h || s.h;
  return `<img src="${esc(root + rel)}" alt="${esc(alt)}"${W ? ` width="${W}" height="${H}"` : ''}${cls ? ` class="${cls}"` : ''}${lazy ? ' loading="lazy"' : ''} decoding="async"${sizes ? ` sizes="${sizes}"` : ''}${fetchpriority ? ` fetchpriority="${fetchpriority}"` : ''}>`;
}
const p = (t) => `<p>${esc(t)}</p>`;
const abs = (rel) => (/^https?:/.test(rel) ? rel : `${BASE}/${rel}`);
const tel = (n) => '+40' + n.replace(/\D/g, '').replace(/^0/, '');
const fmtTel = (n) => n.replace(/\D/g, '').replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3');

/** Fusul orar al României (EET/EEST) pentru date ISO complete. */
function isoWithTz(ev) {
  const { y, m, d } = parts(ev);
  const lastSun = (mon) => { const dt = new Date(Date.UTC(y, mon + 1, 0)); return dt.getUTCDate() - dt.getUTCDay(); };
  // ora de vară: din ultima duminică din martie până în ultima duminică din octombrie
  const summer = (m > 3 && m < 10) || (m === 3 && d >= lastSun(2)) || (m === 10 && d < lastSun(9));
  return `${ev.data}T${ev.ora}:00${summer ? '+03:00' : '+02:00'}`;
}

/* ------------------------------------------------------------------ spectacole */
const bySlug = Object.fromEntries(spectacole.map((s) => [s.slug, s]));
const posterRel = (s) => (exists(`img/spectacole/${s.slug}/afis.jpg`) ? `img/spectacole/${s.slug}/afis.jpg` : 'img/brand/og-default.jpg');
const posterSmall = (s) => (exists(`img/spectacole/${s.slug}/afis-mic.jpg`) ? `img/spectacole/${s.slug}/afis-mic.jpg` : posterRel(s));
const short = (s) => s.titlu_scurt || s.titlu;
const posterAlt = (s) => `Afișul spectacolului „${short(s)}”`;
const SHOWS_MAP = Object.fromEntries(spectacole.map((s) => [s.slug, { titlu: short(s), url: `spectacole/${s.slug}/`, afis: posterSmall(s), categorie: s.categorie }]));
const eventsFor = (slug) => EVENTS.filter((e) => e.spectacol === slug);
const catOf = (e) => (bySlug[e.spectacol] || {}).categorie || e.categorie || 'adulti';

function gallery(slugDir, title) {
  const dir = path.join(ROOT, slugDir);
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter((f) => /\.jpe?g$/i.test(f) && !/-mic\.jpe?g$/i.test(f)).sort();
  return files.map((f, i) => {
    const full = `${slugDir}/${f}`;
    const thumb = `${slugDir}/${f.replace(/\.(jpe?g)$/i, '-mic.$1')}`;
    const custom = alts[full];
    return { full, thumb: exists(thumb) ? thumb : full, alt: custom || `${title} – fotografia ${i + 1} din ${files.length}` };
  });
}
function galleryHtml(items, root) {
  if (!items.length) return '';
  return `<ul class="gallery" data-gallery>${items.map((g) => `<li><a href="${esc(root + g.full)}">${img(g.thumb, g.alt, root)}</a></li>`).join('')}</ul>`;
}

/* ------------------------------------------------------------------ icoane */
const ICON = {
  pin: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>',
  mail: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 8a2 2 0 0 0 0 4v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4a2 2 0 0 1 0-4V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2z"/><path d="M14 4v16" stroke-dasharray="2 2"/></svg>',
  facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.5-1.5h1.6V4.4a21 21 0 0 0-2.3-.1c-2.3 0-3.9 1.4-3.9 4v2.2H7.8v3h2.6V21z"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 7.3A4.7 4.7 0 1 0 16.7 12 4.7 4.7 0 0 0 12 7.3zm0 7.7a3 3 0 1 1 3-3 3 3 0 0 1-3 3zm6-7.9a1.1 1.1 0 1 1-1.1-1.1A1.1 1.1 0 0 1 18 7.1zM21 8a5.4 5.4 0 0 0-1.5-3.6A5.4 5.4 0 0 0 16 3c-1.4-.1-5.6-.1-7 0a5.4 5.4 0 0 0-3.6 1.5A5.4 5.4 0 0 0 3 8c-.1 1.4-.1 5.6 0 7a5.4 5.4 0 0 0 1.5 3.6A5.4 5.4 0 0 0 8 21c1.4.1 5.6.1 7 0a5.4 5.4 0 0 0 3.6-1.5A5.4 5.4 0 0 0 21 16c.1-1.4.1-5.6 0-7zm-2 8.6a3 3 0 0 1-1.7 1.7c-1.2.5-4 .4-5.3.4s-4.1.1-5.3-.4a3 3 0 0 1-1.7-1.7c-.5-1.2-.4-4-.4-5.3s-.1-4.1.4-5.3A3 3 0 0 1 6.7 4.7C7.9 4.2 10.7 4.3 12 4.3s4.1-.1 5.3.4A3 3 0 0 1 19 6.4c.5 1.2.4 4 .4 5.3s.1 4.1-.4 5.3z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
};
const ORNAMENT = '<svg class="ornament" viewBox="0 0 120 14" aria-hidden="true"><path d="M0 7h46M74 7h46" stroke="currentColor" stroke-width="1"/><path d="M60 1l6 6-6 6-6-6z" fill="none" stroke="currentColor"/><circle cx="60" cy="7" r="1.6" fill="currentColor"/></svg>';

/* ------------------------------------------------------------------ JSON-LD */
const THEATER = {
  '@type': 'PerformingArtsTheater',
  '@id': `${BASE}/#teatru`,
  name: site.nume,
  url: `${BASE}/`,
  logo: `${BASE}/img/brand/logo.jpg`,
  image: `${BASE}/img/brand/og-default.jpg`,
  description: site.descriere,
  telephone: site.telefoane.map(tel),
  email: site.email.general,
  address: { '@type': 'PostalAddress', streetAddress: site.adresa.strada, addressLocality: site.adresa.oras, addressRegion: site.adresa.sector, addressCountry: site.adresa.tara },
  geo: { '@type': 'GeoCoordinates', latitude: site.adresa.lat, longitude: site.adresa.lon },
  sameAs: Object.values(site.social),
};
const PLACE = { '@type': 'PerformingArtsTheater', name: site.nume, address: THEATER.address, url: `${BASE}/` };
function eventLd(e) {
  const s = bySlug[e.spectacol];
  const name = e.titlu || (s ? short(s) : e.spectacol);
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'TheaterEvent',
    name,
    startDate: isoWithTz(e),
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: PLACE,
    organizer: { '@type': 'Organization', name: site.nume, url: `${BASE}/` },
    url: s ? `${BASE}/spectacole/${s.slug}/` : `${BASE}/program/`,
  };
  if (s) { ld.image = [abs(posterRel(s))]; ld.description = s.rezumat || ''; }
  if (s && s.categorie === 'copii') ld.typicalAgeRange = (s.varsta || '3-').replace('+', '-');
  if (e.bilete || e.pret) ld.offers = { '@type': 'Offer', url: e.bilete || `${BASE}/program/`, price: String(e.pret || ''), priceCurrency: 'RON', availability: e.sold_out ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock' };
  return ld;
}
const crumbsLd = (items) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: `${BASE}/${url}` })) });

/* ------------------------------------------------------------------ machetă */
const NAV = [
  ['program', 'program/', 'Program & Bilete', 'nav-tickets'],
  ['spectacole', 'spectacole/', 'Spectacole'],
  ['mini', 'mini-coquette/', 'Mini Coquette'],
  ['cursuri', 'cursuri/', 'Cursuri'],
  ['despre', 'despre-noi/', 'Despre noi'],
  ['contact', 'contact/', 'Contact'],
];

function headExtras() {
  let h = '';
  const c = site.cookie_iubenda;
  if (c && c.activ !== false) {
    h += `<script>var _iub=_iub||[];_iub.csConfiguration=${JSON.stringify({ siteId: c.siteId, cookiePolicyId: c.cookiePolicyId, lang: c.lang, storage: { useSiteId: true } })};</script>
<script src="https://cs.iubenda.com/autoblocking/${c.siteId}.js"></script>
<script src="https://cdn.iubenda.com/cs/gpp/stub.js"></script>
<script src="https://cdn.iubenda.com/cs/iubenda_cs.js" charset="UTF-8" async></script>\n`;
  }
  const g = site.analytics && site.analytics.google_ads_id;
  if (g) h += `<script async src="https://www.googletagmanager.com/gtag/js?id=${g}"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${g}');</script>\n`;
  return h;
}

function layout(o) {
  const urlPath = o.path; // ex. 'spectacole/ursul/' ; '' = acasă
  const root = o.root ?? (urlPath ? '../'.repeat(urlPath.split('/').filter(Boolean).length) : '');
  const canonical = `${BASE}/${urlPath}`;
  const title = o.title ? `${o.title} | ${site.nume}` : `${site.nume} – teatru independent în București`;
  const desc = (o.description || site.descriere).replace(/\s+/g, ' ').trim().slice(0, 300);
  const ogImg = abs(o.image || 'img/brand/og-default.jpg');
  const lang = o.lang || 'ro';
  const ld = [...(o.jsonld || [])];
  const alt = (o.alternates || []).map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${BASE}/${u}">`).join('\n');
  const body = typeof o.body === 'function' ? o.body(root) : o.body;
  const navHtml = NAV.map(([k, u, label, cls]) => `<li${cls ? ` class="${cls}"` : ''}><a href="${root}${u}"${o.nav === k ? ' aria-current="page"' : ''}>${esc(label)}</a></li>`).join('');
  return `<!DOCTYPE html>
<html lang="${lang}" data-root="${root}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${canonical}">
${alt}
<meta property="og:type" content="${o.ogType || 'website'}">
<meta property="og:site_name" content="${esc(site.nume)}">
<meta property="og:locale" content="${lang === 'ro' ? 'ro_RO' : lang === 'de' ? 'de_DE' : 'en_GB'}">
<meta property="og:title" content="${esc(o.title || site.nume)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${esc(ogImg)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#990000">
<link rel="icon" href="${root}favicon.ico" sizes="any">
<link rel="icon" href="${root}favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${root}img/brand/apple-touch-icon.png">
<link rel="manifest" href="${root}site.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Alegreya+Sans:ital,wght@0,400;0,700;1,400&family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500;1,600&family=Shadows+Into+Light+Two&display=swap">
<link rel="stylesheet" href="${root}css/style.css">
${ld.map((x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, '\\u003c')}</script>`).join('\n')}
${o.noindex ? '<meta name="robots" content="noindex">' : ''}
${headExtras()}</head>
<body class="${o.bodyClass || ''}">
<a class="skip" href="#continut">${lang === 'de' ? 'Zum Inhalt' : lang === 'en' ? 'Skip to content' : 'Sari la conținut'}</a>
<header class="site-header">
  <div class="wrap">
    <a class="brand" href="${root || './'}" aria-label="${esc(site.nume)} – pagina principală">
      <img src="${root}img/brand/logo-mic.jpg" alt="" width="44" height="44">
      <span class="brand-text"><small>Teatrul</small><span>Coquette</span></span>
    </a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav"><span class="bars" aria-hidden="true"></span><span>Meniu</span></button>
    <nav id="site-nav" class="site-nav" aria-label="Meniu principal">
      <ul>${navHtml}</ul>
      <div class="nav-cta"><a class="btn btn-light" href="${site.bilete.kompostor}" target="_blank" rel="noopener">Cumpără bilete online</a><a class="btn btn-outline-light" href="tel:${tel(site.telefoane[0])}">Rezervări: ${fmtTel(site.telefoane[0])}</a></div>
      <p class="nav-contact">${esc(site.adresa.strada)}, ${esc(site.adresa.sector)}, ${esc(site.adresa.oras)}<br><a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a></p>
    </nav>
  </div>
</header>
${o.shows ? `<script type="application/json" id="shows-map">${JSON.stringify(SHOWS_MAP).replace(/</g, '\\u003c')}</script>` : ''}
<main id="continut">
${body}
</main>
${footer(root)}
${(o.scripts || []).join('\n')}
<script type="module" src="${root}js/main.js"></script>
</body>
</html>
`;
}

function footer(root) {
  return `<footer class="site-footer">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <span class="brand-text"><small>Teatrul</small><span>Coquette</span></span>
        <p>Un spațiu de teatru alternativ, cald și prietenos. Seara – spectacole de teatru; dimineața – Mini Coquette, spectacole pentru copii.</p>
        <div class="socials">
          <a href="${site.social.facebook}" target="_blank" rel="noopener" aria-label="Teatrul Coquette pe Facebook">${ICON.facebook}</a>
          <a href="${site.social.instagram}" target="_blank" rel="noopener" aria-label="Teatrul Coquette pe Instagram">${ICON.instagram}</a>
        </div>
      </div>
      <div>
        <h2>Unde ne găsiți</h2>
        <p>${esc(site.adresa.strada)}<br>${esc(site.adresa.sector)}, ${esc(site.adresa.oras)}</p>
        <p><a href="https://www.google.com/maps/dir/?api=1&amp;destination=${site.adresa.lat},${site.adresa.lon}" target="_blank" rel="noopener">Indicații de orientare</a></p>
      </div>
      <div>
        <h2>Rezervări</h2>
        <ul>
          ${site.telefoane.map((t) => `<li><a href="tel:${tel(t)}">${fmtTel(t)}</a></li>`).join('')}
          <li>${esc(site.program_telefon)}</li>
          <li><a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a></li>
          <li><a href="${site.bilete.kompostor}" target="_blank" rel="noopener">Bilete online (Kompostor)</a></li>
        </ul>
      </div>
      <div>
        <h2>Noutăți</h2>
        <p>Noutăți, știri și anunțuri pentru public și artiști pe paginile noastre de social-media.</p>
        <ul>
          <li><a href="${site.social.facebook}" target="_blank" rel="noopener">Facebook</a></li>
          <li><a href="${site.social.instagram}" target="_blank" rel="noopener">Instagram</a></li>
          <li><a href="${root}noutati/">Noutăți &amp; știri</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>© 2014–<span data-year>${TODAY.slice(0, 4)}</span> ${esc(site.nume)}</span>
      <span><a href="${root}noutati/">Noutăți</a> · <a href="${root}despre-noi/">Despre noi</a> · <a href="${root}docs/formular-230.pdf">Formular 230</a> · <a href="https://www.iubenda.com/privacy-policy/${site.cookie_iubenda.cookiePolicyId}/cookie-policy" class="iubenda-nostyle" target="_blank" rel="noopener">Politica cookie</a>${site.cookie_iubenda.activ !== false ? ' · <a href="#" class="iubenda-cs-preferences-link">Preferințe cookie</a>' : ''}</span>
    </div>
  </div>
</footer>`;
}

/* ------------------------------------------------------------------ componente */
function showCard(s, root, { next = true } = {}) {
  const ne = eventsFor(s.slug)[0];
  const kids = s.categorie === 'copii';
  return `<article class="card" data-status="${s.stagiune ? 'stagiune' : 'arhiva'}" data-cat="${s.categorie}">
  <div class="card-poster">${kids ? '<span class="card-tag kids">Mini Coquette</span>' : ''}${!s.stagiune ? '<span class="card-tag archive">Arhivă</span>' : ''}${img(posterSmall(s), posterAlt(s), root)}</div>
  <h3><a href="${root}spectacole/${s.slug}/">${esc(short(s))}</a></h3>
  ${s.autor ? `<p>${esc(s.autor)}</p>` : ''}
  ${next && ne ? `<p class="next">${esc(longDate(ne).replace(/ \d{4}$/, ''))}, ${esc(ne.ora)}</p>` : ''}
</article>`;
}
function posterCard(a, root) {
  const inner = img(a.afis_mic || a.afis, a.alt || `Afișul spectacolului „${a.titlu}”`, root);
  const href = a.link ? (/^https?:/.test(a.link) ? a.link : root + a.link) : root + a.afis;
  return `<article class="card" data-status="${a.stagiune ? 'stagiune' : 'arhiva'}" data-cat="${a.categorie || 'adulti'}">
  <div class="card-poster">${a.categorie === 'copii' ? '<span class="card-tag kids">Mini Coquette</span>' : ''}${a.stagiune ? '' : '<span class="card-tag archive">Arhivă</span>'}${inner}</div>
  <h3><a href="${esc(href)}"${/^https?:/.test(a.link || '') ? ' target="_blank" rel="noopener"' : ''}>${esc(a.titlu)}</a></h3>
  ${a.descriere ? `<p>${esc(a.descriere)}</p>` : ''}
</article>`;
}
function ytHtml(v, title) {
  return `<div class="yt"><button type="button" data-yt="${esc(v.id)}"${v.start ? ` data-start="${v.start}"` : ''} aria-label="Redă videoclipul: ${esc(title)}"><img src="https://i.ytimg.com/vi/${esc(v.id)}/hqdefault.jpg" alt="" loading="lazy" width="480" height="360"><span class="play" aria-hidden="true"></span></button></div>`;
}
function linkText(l) {
  if (l.text) return esc(l.text);
  try { const u = new URL(l.url); return esc(u.hostname.replace(/^www\./, '')) + `<small>${esc(decodeURIComponent(u.pathname).replace(/\/$/, '').replace(/[-_]/g, ' ').replace(/^\//, ''))}</small>`; } catch { return esc(l.url); }
}
function linkHref(l, root) { return /^https?:|^mailto:/.test(l.url) ? l.url : root + l.url; }

/* ================================================================== PAGINI */

/* ---------- Acasă ---------- */
{
  const adultSeason = spectacole.filter((s) => s.stagiune && s.categorie === 'adulti');
  const kidsSeason = spectacole.filter((s) => s.stagiune && s.categorie === 'copii');
  // primele spectacole din stagiune: cele cu reprezentații viitoare
  const order = (a, b) => (eventsFor(a.slug)[0] ? 0 : 1) - (eventsFor(b.slug)[0] ? 0 : 1);
  adultSeason.sort(order); kidsSeason.sort(order);
  const first = EVENTS[0];
  const firstShow = first && bySlug[first.spectacol];
  const nextEvents = EVENTS.slice(0, 6);
  out('index.html', layout({
    path: '',
    shows: true,
    description: site.descriere,
    jsonld: [{ '@context': 'https://schema.org', ...THEATER }, { '@context': 'https://schema.org', '@type': 'WebSite', name: site.nume, url: `${BASE}/`, inLanguage: 'ro' }, ...EVENTS.slice(0, 12).map(eventLd)],
    body: (r) => `
<section class="hero">
  <div class="wrap">
    <div>
      ${img('img/brand/logo.jpg', 'Sigla Teatrului Coquette', r, { cls: 'hero-logo', lazy: false, fetchpriority: 'high' })}
      <h1><em>Bun venit pe pagina Teatrului Coquette!</em>Teatrul Coquette</h1>
      <p class="lead">Aici e un spațiu de teatru alternativ, cald și prietenos, pentru publicul curios, dornic de experiențe inedite, dornic de descoperiri artistice.</p>
      <p>Vino să stai aproape de actori, în toiul poveștii și cu mintea călătorind departe alături de noi!</p>
      <div class="actions">
        <a class="btn btn-light" href="${r}program/">Program &amp; bilete</a>
        <a class="btn btn-outline-light" href="${r}spectacole/">Toate spectacolele</a>
      </div>
    </div>
    ${firstShow ? `<aside class="hero-card" aria-label="Următorul spectacol">
      ${img(posterSmall(firstShow), posterAlt(firstShow), r, { lazy: false })}
      <div>
        <p class="k">Următorul spectacol</p>
        <h2><a href="${r}spectacole/${firstShow.slug}/">${esc(short(firstShow))}</a></h2>
        <p>${esc(longDate(first))}, ora ${esc(first.ora)}${first.pret ? ` · ${esc(first.pret)} lei` : ''}</p>
        <a class="btn btn-small" href="${esc(first.bilete || r + 'program/')}"${first.bilete ? ' target="_blank" rel="noopener"' : ''}>Cumpără bilet</a>
      </div>
    </aside>` : ''}
  </div>
</section>

<section class="section-tight" aria-labelledby="ce-gasesti">
  <div class="wrap">
    <h2 id="ce-gasesti" class="sr-only">Ce găsești la noi?</h2>
    <p class="center muted mt-1">Ce găsești la noi?</p>
    <div class="split">
      <a class="split-card night" href="${r}spectacole/">
        <span class="time">Seara</span>
        <h3>Spectacole de seară</h3>
        <p>Dacă vii seara, găsești spectacole din cele mai diverse căutări artistice și povești pentru oameni mari.</p>
        <span class="link-arrow">Stagiunea curentă</span>
      </a>
      <a class="split-card morning" href="${r}mini-coquette/">
        <span class="time">Dimineața</span>
        <h3>Mini Coquette</h3>
        <p>Dacă vii dimineața - spectacole pentru copii.</p>
        <span class="link-arrow">Spectacolele pentru copii</span>
      </a>
    </div>
  </div>
</section>

<section class="section" aria-labelledby="urmatoarele" data-program-box>
  <div class="wrap">
    <div class="section-head">
      <div><span class="eyebrow">Program</span><h2 id="urmatoarele">Următoarele spectacole</h2></div>
      <a class="link-arrow" href="${r}program/">Tot programul</a>
    </div>
    <div data-program="list" data-limit="6" data-thumbs>${eventList(nextEvents, SHOWS_MAP, r, { thumbs: true })}</div>
    <p class="empty-state" data-program-empty${nextEvents.length ? ' hidden' : ''}>Programul următoarelor spectacole va fi anunțat în curând. Pentru rezervări: <a href="tel:${tel(site.telefoane[0])}">${fmtTel(site.telefoane[0])}</a> sau <a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a>.</p>
  </div>
</section>

<section class="section dark" aria-labelledby="stagiunea">
  <div class="wrap">
    <div class="section-head">
      <div><span class="eyebrow">Seara</span><h2 id="stagiunea">Stagiunea curentă</h2></div>
      <a class="link-arrow" href="${r}spectacole/">Catalogul complet</a>
    </div>
    <div class="cards">${adultSeason.map((s) => showCard(s, r)).join('\n')}${afise.filter((a) => a.stagiune && a.categorie !== 'copii').map((a) => posterCard(a, r)).join('\n')}</div>
    <p class="mt-2 center"><a class="btn btn-outline-light" href="${r}spectacole/#arhiva">Vezi arhiva spectacolelor</a></p>
  </div>
</section>

<section class="section mini" aria-labelledby="mini">
  <div class="wrap">
    <div class="section-head">
      <div><span class="eyebrow">Dimineața · pentru copii</span><h2 id="mini">Mini Coquette</h2></div>
      <a class="link-arrow" href="${r}mini-coquette/">Toate spectacolele pentru copii</a>
    </div>
    <p class="lead" style="max-width:46em">Mini Coquette este sectia Teatrului Coquette dedicata copiilor. Prin activitatile noastre ne dorim sa le aducem celor mici un plus de bucurie si joaca in activitatile lor zilnice.</p>
    <div class="scroller mt-2">${kidsSeason.slice(0, 10).map((s) => showCard(s, r)).join('\n')}</div>
    <div class="pill-links">
      <a class="btn" href="${r}mini-coquette/atelierul-de-povesti/">Atelierul de povești</a>
      <a class="btn btn-ghost" href="${r}cursuri/">Cursuri de teatru pentru copii</a>
    </div>
  </div>
</section>

<section class="section" aria-labelledby="cursuri">
  <div class="wrap feature">
    <div>
      <span class="eyebrow">Cursuri</span>
      <h2 id="cursuri">Cursuri de teatru pentru copii</h2>
      <p class="lead">Teatrul Coquette vine în întâmpinarea copiilor talentați cu un curs dedicat lor.</p>
      <p>Cursul durează două luni, care se vor finaliza cu un spectacol la care tu, părintele, vei putea să vezi cum s-a deschis copilul tău și cât de creativ este. Grupa va fi formată din maxim 10 copii, pentru a ne asigura că fiecare primește atenție în egală măsură.</p>
      <div class="pill-links">
        <a class="btn" href="${r}cursuri/">Detalii și înscriere</a>
        <a class="btn btn-ghost" href="${r}en/theatre-classes-for-children/" hreflang="en" lang="en">English</a>
        <a class="btn btn-ghost" href="${r}de/theaterkurse-und-workshops-fuer-kinder/" hreflang="de" lang="de">Deutsch</a>
      </div>
    </div>
    ${img('img/pagini/cursuri.jpg', alts['img/pagini/cursuri.jpg'] || 'Copii la cursul de teatru Mini Coquette', r)}
  </div>
</section>

<section class="section-tight paper">
  <div class="wrap center">
    ${ORNAMENT}
    <p class="lead mb-0"><strong>${esc(site.adresa.strada)}, ${esc(site.adresa.sector)}, ${esc(site.adresa.oras)}</strong></p>
    <p>Rezervări: <a href="tel:${tel(site.telefoane[0])}">${fmtTel(site.telefoane[0])}</a>, <a href="tel:${tel(site.telefoane[1])}">${fmtTel(site.telefoane[1])}</a> (${esc(site.program_telefon)}) · <a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a></p>
    <a class="link-arrow" href="${r}contact/">Contact și hartă</a>
  </div>
</section>`,
  }));
}

/* ---------- Program & bilete ---------- */
out('program/index.html', layout({
  path: 'program/',
  nav: 'program',
  shows: true,
  title: 'Program & bilete',
  description: 'Programul Teatrului Coquette: date, ore și prețuri pentru spectacolele de seară și spectacolele pentru copii (Mini Coquette). Cumpărați bilete online sau rezervați la 0754 990 017.',
  jsonld: [crumbsLd([['Acasă', ''], ['Program & bilete', 'program/']]), ...EVENTS.map(eventLd)],
  body: (r) => `
<section class="page-hero">
  <div class="wrap">
    <nav class="crumbs" aria-label="Sunteți aici"><ol><li><a href="${r}">Acasă</a></li><li aria-current="page">Program &amp; bilete</li></ol></nav>
    <h1>Program &amp; bilete</h1>
    <p class="lead">Ce jucam, unde suntem, cum dati de noi</p>
    <div class="pill-links"><a class="btn btn-light" href="${site.bilete.kompostor}" target="_blank" rel="noopener">${ICON.ticket} Toate biletele pe Kompostor</a><a class="btn btn-outline-light" href="tel:${tel(site.telefoane[0])}">Rezervări: ${fmtTel(site.telefoane[0])}</a></div>
  </div>
</section>
<section class="section">
  <div class="wrap content-grid">
    <div data-filter-scope data-filter-items=".ev" data-program-box>
      <div class="filters" data-filter-group="cat" role="group" aria-label="Filtrează programul">
        <span class="filters-label">Arată</span>
        <button class="chip" type="button" data-value="toate" aria-pressed="true">Toate</button>
        <button class="chip" type="button" data-value="adulti" aria-pressed="false">Seara</button>
        <button class="chip" type="button" data-value="copii" aria-pressed="false">Mini Coquette · copii</button>
      </div>
      <div data-program="list" data-months data-thumbs>${eventList(EVENTS, SHOWS_MAP, r, { months: true, thumbs: true })}</div>
      <p class="empty-state" data-program-empty${EVENTS.length ? ' hidden' : ''}>Programul următoarelor spectacole va fi anunțat în curând. Ne puteți contacta oricând pentru rezervări.</p>
      <p class="empty-state" data-filter-empty hidden>Nu există reprezentații în această categorie momentan.</p>
    </div>
    <aside>
      <div class="aside-box">
        <h2>Rezervări</h2>
        <ul class="contact-list">
          <li>${ICON.phone}<span>${site.telefoane.map((t) => `<a href="tel:${tel(t)}">${fmtTel(t)}</a>`).join(', ')}<br><span class="muted">${esc(site.program_telefon)}</span></span></li>
          <li>${ICON.mail}<span>Rezervari: <a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a></span></li>
          <li>${ICON.pin}<span>Adresa: ${esc(site.adresa.text)}</span></li>
        </ul>
      </div>
      <div class="notice">
        <p>Stimati spectatori, pentru o experienta placuta pentru dumneavoastra si pentru ceilalti spectatori, va rugam tineti cont de ora inceperii spectacolului!</p>
        <p><strong>Dupa inceperea reprezentatiei, biletele isi pierd valabilitatea!</strong></p>
        <p class="mb-0">Biletele rezervate pot fi ridicate de la sediul nostru cu un telefon in prealabil, sau cu cel putin 30 de minute inaintea inceperii spectacolului.</p>
      </div>
      <div class="aside-box mt-2">
        <h2>Bilete si in retelele:</h2>
        <div class="logos">
          <a href="${site.bilete.kompostor}" target="_blank" rel="noopener" style="font-weight:700;text-decoration:none">Kompostor</a>
          ${site.bilete.retele.map((b) => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${img(b.logo, b.nume, r)}</a>`).join('')}
        </div>
      </div>
    </aside>
  </div>
</section>`,
}));

/* ---------- Catalog spectacole ---------- */
{
  const sorted = [...spectacole].sort((a, b) => (b.stagiune - a.stagiune) || ((eventsFor(a.slug)[0] ? 0 : 1) - (eventsFor(b.slug)[0] ? 0 : 1)));
  const nSeason = spectacole.filter((s) => s.stagiune).length + afise.filter((a) => a.stagiune).length;
  const nArch = spectacole.length + afise.length - nSeason;
  out('spectacole/index.html', layout({
    path: 'spectacole/',
    nav: 'spectacole',
    title: 'Spectacole',
    description: 'Repertoriul Teatrului Coquette: spectacolele din stagiunea curentă și arhiva – spectacole de seară și spectacole Mini Coquette pentru copii, dimineața.',
    jsonld: [crumbsLd([['Acasă', ''], ['Spectacole', 'spectacole/']]), { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: spectacole.filter((s) => s.stagiune).map((s, i) => ({ '@type': 'ListItem', position: i + 1, url: `${BASE}/spectacole/${s.slug}/`, name: short(s) })) }],
    body: (r) => `
<section class="page-hero">
  <div class="wrap">
    <nav class="crumbs" aria-label="Sunteți aici"><ol><li><a href="${r}">Acasă</a></li><li aria-current="page">Spectacole</li></ol></nav>
    <h1>Spectacole</h1>
    <p class="lead">Dacă vii seara, găsești spectacole din cele mai diverse căutări artistice și povești pentru oameni mari. Dacă vii dimineața - spectacole pentru copii.</p>
  </div>
</section>
<section class="section" data-filter-scope data-filter-items=".card">
  <div class="wrap">
    <div class="filter-bar">
      <div class="filters" data-filter-group="status" role="group" aria-label="Stagiune sau arhivă">
        <span class="filters-label">Repertoriu</span>
        <button class="chip" type="button" data-value="stagiune" aria-pressed="true">În stagiune (${nSeason})</button>
        <button class="chip" type="button" data-value="arhiva" aria-pressed="false">Arhivă (${nArch})</button>
        <button class="chip" type="button" data-value="toate" aria-pressed="false">Toate</button>
      </div>
      <div class="filters" data-filter-group="cat" role="group" aria-label="Public">
        <span class="filters-label">Public</span>
        <button class="chip" type="button" data-value="toate" aria-pressed="true">Toți</button>
        <button class="chip" type="button" data-value="adulti" aria-pressed="false">Seara</button>
        <button class="chip" type="button" data-value="copii" aria-pressed="false">Copii · Mini Coquette</button>
      </div>
    </div>
    <p class="muted" aria-live="polite"><span data-filter-count></span></p>
    <div class="cards">
${sorted.map((s) => showCard(s, r)).join('\n')}
${afise.map((a) => posterCard(a, r)).join('\n')}
    </div>
    <p class="empty-state" data-filter-empty hidden>Nu am găsit spectacole pentru această combinație de filtre.</p>
  </div>
</section>`,
  }));
}

/* ---------- Pagina fiecărui spectacol ---------- */
for (const s of spectacole) {
  const evs = eventsFor(s.slug);
  const kids = s.categorie === 'copii';
  const gal = gallery(`img/spectacole/${s.slug}/galerie`, `Scenă din spectacolul „${short(s)}”`);
  const price = evs.find((e) => e.pret)?.pret;
  const related = spectacole.filter((x) => x.slug !== s.slug && x.categorie === s.categorie && x.stagiune).slice(0, 4);
  const facts = [
    ['Premiera', s.premiera], ['Durata', s.durata], ['Vârstă recomandată', s.varsta],
    ['Preț bilet', price ? `${price} lei` : s.pret_text ? s.pret_text.replace(/^Intrare:\s*/, '') : ''],
  ].filter(([, v]) => v);
  const ld = [crumbsLd([['Acasă', ''], ['Spectacole', 'spectacole/'], [short(s), `spectacole/${s.slug}/`]]), ...evs.map(eventLd)];
  const meta = s.rezumat || (s.descriere || [])[0] || '';
  out(`spectacole/${s.slug}/index.html`, layout({
    path: `spectacole/${s.slug}/`,
    nav: kids ? 'mini' : 'spectacole',
    title: `${short(s)}${s.autor ? ' – ' + s.autor.replace(/^de /i, '') : ''}`,
    description: `${short(s)} la Teatrul Coquette${kids ? ' (Mini Coquette, spectacol pentru copii)' : ''}. ${meta}`,
    image: posterRel(s),
    ogType: 'article',
    jsonld: ld,
    body: (r) => `
<section class="page-hero ${kids ? 'kids' : 'dark-hero'}">
  <div class="wrap">
    <nav class="crumbs" aria-label="Sunteți aici"><ol><li><a href="${r}">Acasă</a></li><li><a href="${r}${kids ? 'mini-coquette/' : 'spectacole/'}">${kids ? 'Mini Coquette' : 'Spectacole'}</a></li><li aria-current="page">${esc(short(s))}</li></ol></nav>
    <div class="show-hero">
      <figure class="show-poster"><a href="${r}${posterRel(s)}" aria-label="Afișul la dimensiune mare">${img(posterRel(s), posterAlt(s), r, { lazy: false, fetchpriority: 'high' })}</a></figure>
      <div>
        <ul class="tags">
          <li class="tag ${s.stagiune ? 'solid' : ''}">${s.stagiune ? 'În stagiune' : 'Arhivă'}</li>
          <li class="tag">${kids ? 'Mini Coquette · copii' : s.familie ? 'Pentru întreaga familie' : 'Spectacol de seară'}</li>
        </ul>
        <h1>${esc(s.titlu)}</h1>
        ${s.autor ? `<p class="show-author">${esc(s.autor)}</p>` : ''}
        ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
        <div class="dates-box" data-program-box>
          <h2>${s.stagiune ? 'Următoarele reprezentații' : 'Spectacol din arhivă'}</h2>
          <div data-program="dates" data-show="${s.slug}">${evs.length ? dateList(evs, r) : ''}</div>
          <p data-program-empty${evs.length ? ' hidden' : ''} class="mb-0">${s.stagiune
            ? `Momentan nu sunt reprezentații anunțate. Urmăriți <a href="${r}program/">programul</a> sau sunați la <a href="tel:${tel(site.telefoane[0])}">${fmtTel(site.telefoane[0])}</a>.`
            : `Acest spectacol nu se mai joacă în prezent. Vedeți <a href="${r}program/">ce jucăm acum</a>.`}</p>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="section">
  <div class="wrap content-grid">
    <div>
      <div class="prose">
        <h2>Despre spectacol</h2>
        ${(s.descriere || []).map(p).join('\n')}
        ${s.nota ? `<p><strong>${esc(s.nota)}</strong></p>` : ''}
      </div>
      ${(s.citate || []).length ? `<div class="mt-2">${s.citate_titlu ? `<h2>${esc(s.citate_titlu.replace(/:$/, ''))}</h2>` : ''}${s.citate.map((c) => `<blockquote class="quote"><p>${esc(c.text)}</p><footer>— ${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.sursa)}</a>` : esc(c.sursa)}</footer></blockquote>`).join('')}</div>` : ''}
      ${(s.sectiuni || []).map((x) => `<div class="mt-2"><h2>${esc(x.titlu.replace(/:$/, ''))}</h2><ul class="credits${x.premiu ? ' award' : ''}">${x.linii.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`).join('')}
      ${(s.video || []).length ? `<div class="mt-2"><h2>Video</h2><div class="videos${s.video.length > 1 ? ' two' : ''}">${s.video.map((v) => ytHtml(v, short(s))).join('')}</div></div>` : ''}
    </div>
    <aside>
      ${(s.credite || []).length ? `<div class="aside-box"><h2>${esc((s.credite_titlu || 'Echipa').replace(/:$/, ''))}</h2><ul class="credits">${s.credite.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></div>` : ''}
      ${(s.presa || []).length ? `<div class="aside-box"><h2>${esc((s.presa_titlu || 'Presă și cronici').replace(/:$/, ''))}</h2><ul class="links-list">${s.presa.map((l) => `<li><a href="${esc(linkHref(l, r))}"${/^https?:/.test(l.url) ? ' target="_blank" rel="noopener"' : ''}>${linkText(l)}</a></li>`).join('')}</ul></div>` : ''}
      ${(s.linkuri || []).length ? `<div class="aside-box"><h2>Linkuri</h2><ul class="links-list">${s.linkuri.map((l) => `<li><a href="${esc(linkHref(l, r))}"${/^https?:/.test(l.url) ? ' target="_blank" rel="noopener"' : ''}>${esc(l.text)}</a></li>`).join('')}</ul></div>` : ''}
      ${(s.sigle || []).length ? `<div class="logos">${s.sigle.map((g) => `<span>${img(g.src, g.alt, r)}</span>`).join('')}</div>` : ''}
      <div class="aside-box">
        <h2>Rezervări</h2>
        <p class="mb-0"><a href="tel:${tel(site.telefoane[0])}">${fmtTel(site.telefoane[0])}</a> · <a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a><br><span class="muted">${esc(site.program_telefon)}</span></p>
      </div>
    </aside>
  </div>
</section>
${gal.length ? `<section class="section paper"><div class="wrap"><h2>Galerie foto</h2>${galleryHtml(gal, r)}${s.foto ? `<p class="photo-credit">${esc(s.foto)}</p>` : ''}</div></section>` : ''}
${related.length ? `<section class="section ${kids ? 'mini' : 'dark'}"><div class="wrap"><div class="section-head"><h2>${kids ? 'Alte spectacole Mini Coquette' : 'Tot în stagiune'}</h2><a class="link-arrow" href="${r}${kids ? 'mini-coquette/' : 'spectacole/'}">Vezi toate</a></div><div class="cards">${related.map((x) => showCard(x, r)).join('')}</div></div></section>` : ''}`,
  }));
}

/* ---------- Mini Coquette ---------- */
{
  const kids = spectacole.filter((s) => s.categorie === 'copii').sort((a, b) => b.stagiune - a.stagiune);
  const kidsEvents = EVENTS.filter((e) => catOf(e) === 'copii');
  out('mini-coquette/index.html', layout({
    path: 'mini-coquette/',
    nav: 'mini',
    shows: true,
    title: 'Mini Coquette – teatru pentru copii',
    description: 'Spectacole de teatru pentru copii, povesti, basme, lecturi scenice, ateliere – Mini Coquette, secția Teatrului Coquette dedicată copiilor.',
    jsonld: [crumbsLd([['Acasă', ''], ['Mini Coquette', 'mini-coquette/']]), ...kidsEvents.map(eventLd)],
    body: (r) => `
<section class="page-hero kids">
  <div class="wrap">
    <nav class="crumbs" aria-label="Sunteți aici"><ol><li><a href="${r}">Acasă</a></li><li aria-current="page">Mini Coquette</li></ol></nav>
    <h1 class="hand" style="font-family:var(--hand);font-weight:400">Mini Coquette</h1>
    <p class="lead">Mini Coquette este sectia Teatrului Coquette dedicata copiilor.</p>
    <p>Prin activitatile noastre ne dorim sa le aducem celor mici un plus de bucurie si joaca in activitatile lor zilnice.</p>
  </div>
</section>
<section class="section">
  <div class="wrap two-col">
    <div class="prose">
      <h2>De ce Mini Coquette?</h2>
      <p>Pentru ca noi credem in puterea jocului si a creativitatii copilului si putem dovedi ca a invata poate fi distractiv si extrem de placut. Avem doua “ramuri” in care il incurajam sa aplice ceea ce a invatat: <a href="${r}cursuri/">Atelierele Mini Coquette</a> si Spectacolele, prin care propunem metode practice de deprindere a limbilor germana si engleza, imbinate cu activitati de dezvoltare a creativitatii (modelaj, muzica, etc.)</p>
      <div class="pill-links"><a class="btn" href="${r}mini-coquette/atelierul-de-povesti/">Atelierul de povești</a><a class="btn btn-ghost" href="${r}cursuri/">Cursuri de teatru</a></div>
    </div>
    <div data-program-box>
      <h2>Următoarele spectacole pentru copii</h2>
      <div data-program="list" data-cat="copii" data-limit="5">${eventList(kidsEvents.slice(0, 5), SHOWS_MAP, r)}</div>
      <p class="empty-state" data-program-empty${kidsEvents.length ? ' hidden' : ''}>În curând anunțăm noile date. Rezervări: <a href="tel:${tel(site.telefoane[0])}">${fmtTel(site.telefoane[0])}</a>.</p>
    </div>
  </div>
</section>
<section class="section mini" data-filter-scope data-filter-items=".card">
  <div class="wrap">
    <div class="section-head"><h2>Spectacolele Mini Coquette</h2></div>
    <div class="filters" data-filter-group="status" role="group" aria-label="Stagiune sau arhivă">
      <button class="chip" type="button" data-value="toate" aria-pressed="true">Toate</button>
      <button class="chip" type="button" data-value="stagiune" aria-pressed="false">În stagiune</button>
      <button class="chip" type="button" data-value="arhiva" aria-pressed="false">Arhivă</button>
    </div>
    <div class="cards">
${kids.map((s) => showCard(s, r)).join('\n')}
${afise.filter((a) => a.categorie === 'copii').map((a) => posterCard(a, r)).join('\n')}
    </div>
    <p class="mt-2 muted">* spectacolul se joaca, la cerere, si in limba engleza/ franceza<br>** spectacolul se joaca, la cerere, și in limba germana</p>
  </div>
</section>`,
  }));
}

/* ---------- Pagini din fragmente (src/pagini) ---------- */
function fragment(name, root, extra = {}) {
  const vars = {
    root, email_general: site.email.general, email_ruxandra: site.email.ruxandra,
    facebook: site.social.facebook, instagram: site.social.instagram,
    ...extra,
  };
  for (const [k, file] of [['cursuri', 'img/pagini/cursuri.jpg'], ['cursuri_en', 'img/pagini/cursuri-en.jpg'], ['atelier', 'img/pagini/atelier.jpg']]) {
    const sz = imgSize(file) || {};
    vars['w_' + k] = sz.w || ''; vars['h_' + k] = sz.h || '';
  }
  vars.alt_cursuri = alts['img/pagini/cursuri.jpg'] || 'Copii la cursul de teatru Mini Coquette';
  vars.alt_cursuri_en = alts['img/pagini/cursuri-en.jpg'] || 'Children at the Mini Coquette acting class';
  vars.alt_cursuri_de = alts['img/pagini/cursuri.jpg#de'] || 'Kinder beim Theaterkurs Mini Coquette';
  vars.alt_atelier = alts['img/pagini/atelier.jpg'] || 'Atelierul de Povești la Teatrul Coquette';
  vars.alt_brand = alts['img/parteneri/brand.jpg'] || 'Partener al Teatrului Coquette';
  return rd(`src/pagini/${name}.html`).replace(/<!--[\s\S]*?-->\n?/, '').replace(/\{\{(\w+)\}\}/g, (_, k) => (k in vars ? vars[k] : ''));
}
function simplePage({ file, path: pth, nav, title, h1, lead, description, frag, lang = 'ro', crumbs, alternates, heroClass = '', extra, scripts, jsonld = [] }) {
  out(file, layout({
    path: pth, nav, title, description, lang, alternates, scripts,
    jsonld: [crumbsLd(crumbs), ...jsonld],
    body: (r) => `
<section class="page-hero ${heroClass}">
  <div class="wrap">
    <nav class="crumbs" aria-label="${lang === 'de' ? 'Sie sind hier' : lang === 'en' ? 'You are here' : 'Sunteți aici'}"><ol>${crumbs.map(([n, u], i) => (i === crumbs.length - 1 ? `<li aria-current="page">${esc(n)}</li>` : `<li><a href="${r}${u}">${esc(n)}</a></li>`)).join('')}</ol></nav>
    <h1${heroClass === 'kids' ? ' style="font-family:var(--hand);font-weight:400"' : ''}>${esc(h1)}</h1>
    ${lead ? `<p class="lead">${esc(lead)}</p>` : ''}
  </div>
</section>
${fragment(frag, r, typeof extra === 'function' ? extra(r) : extra)}`,
  }));
}
const COURSE_ALT = [['ro', 'cursuri/'], ['en', 'en/theatre-classes-for-children/'], ['de', 'de/theaterkurse-und-workshops-fuer-kinder/'], ['x-default', 'cursuri/']];

simplePage({
  file: 'despre-noi/index.html', path: 'despre-noi/', nav: 'despre', title: 'Despre noi', h1: 'Despre noi',
  lead: 'Teatru independent din București, înființat în martie 2015 de Ruxandra Bălașu și Ingrid Bonța.',
  description: 'Teatrul Coquette este înfiinţat în martie 2015 de către Ruxandra Bălașu și Ingrid Bonța: spectacole de teatru, educație non-formală, turnee și festivaluri internaționale.',
  frag: 'despre-noi', crumbs: [['Acasă', ''], ['Despre noi', 'despre-noi/']],
});
simplePage({
  file: 'cursuri/index.html', path: 'cursuri/', nav: 'cursuri', title: 'Cursuri de teatru pentru copii', h1: 'Cursuri de teatru pentru copii',
  description: 'Cursuri de teatru pentru copii la Teatrul Coquette: două luni, grupe de maxim 10 copii, spectacol final. Cursul se desfășoară și în engleză sau germană.',
  frag: 'cursuri', crumbs: [['Acasă', ''], ['Cursuri', 'cursuri/']], alternates: COURSE_ALT, heroClass: 'kids',
  jsonld: [{ '@context': 'https://schema.org', '@type': 'Course', name: 'Cursuri de teatru pentru copii', description: 'Cursul durează două luni, care se vor finaliza cu un spectacol. Grupa va fi formată din maxim 10 copii.', inLanguage: ['ro', 'en', 'de'], provider: { '@type': 'Organization', name: site.nume, url: `${BASE}/` }, offers: { '@type': 'Offer', price: '480', priceCurrency: 'RON', category: 'Paid' } }],
});
simplePage({
  file: 'en/theatre-classes-for-children/index.html', path: 'en/theatre-classes-for-children/', nav: 'cursuri', lang: 'en',
  title: 'Acting classes for children', h1: 'Acting classes for children',
  description: 'Acting classes for children at Theatre Coquette, Bucharest: a two-month class, groups of 10 children, a final performance. 480 ron.',
  frag: 'cursuri-en', crumbs: [['Teatrul Coquette', ''], ['Acting classes for children', 'en/theatre-classes-for-children/']], alternates: COURSE_ALT, heroClass: 'kids',
});
simplePage({
  file: 'de/theaterkurse-und-workshops-fuer-kinder/index.html', path: 'de/theaterkurse-und-workshops-fuer-kinder/', nav: 'cursuri', lang: 'de',
  title: 'Theaterkurse und Workshops für Kinder', h1: 'Theaterkurse und Workshops für Kinder',
  description: 'Theaterkurse und Workshops für Kinder im Theater Coquette, Bukarest: zwei Monate, maximal 10 Kinder, ein Theaterstück zum Abschluss. Der Kurs kostet 480 Lei.',
  frag: 'cursuri-de', crumbs: [['Teatrul Coquette', ''], ['Theaterkurse für Kinder', 'de/theaterkurse-und-workshops-fuer-kinder/']], alternates: COURSE_ALT, heroClass: 'kids',
});
simplePage({
  file: 'mini-coquette/atelierul-de-povesti/index.html', path: 'mini-coquette/atelierul-de-povesti/', nav: 'mini',
  title: 'Atelierul de povești', h1: 'Atelierul de povești', lead: 'Bine ați venit in regatul poveștilor!',
  description: 'Atelierul de Povești – activitate interactivă Mini Coquette care îmbină teatrul, improvizația și desenul pentru a reconstitui o poveste. Pentru copii și întreaga familie.',
  frag: 'atelierul-de-povesti', crumbs: [['Acasă', ''], ['Mini Coquette', 'mini-coquette/'], ['Atelierul de povești', 'mini-coquette/atelierul-de-povesti/']], heroClass: 'kids',
  extra: (r) => ({ galerie_atelier: galleryHtml(gallery('img/pagini/atelier', 'Atelierul de Povești la Teatrul Coquette'), r) }),
});
simplePage({
  file: 'noutati/index.html', path: 'noutati/', nav: '', title: 'Noutăți & știri', h1: 'Noutăți & știri',
  description: 'Ce se mai intampla la Teatrul Coquette, noutati, program – urmăriți-ne pe Facebook și Instagram.',
  frag: 'noutati', crumbs: [['Acasă', ''], ['Noutăți & știri', 'noutati/']],
  scripts: [`<script src="${site.newsletter.mailchimp_popup_script}" async></script>`],
});

/* ---------- Contact ---------- */
out('contact/index.html', layout({
  path: 'contact/', nav: 'contact', title: 'Contact',
  description: `Teatrul Coquette: ${site.adresa.text}. Rezervări la ${site.telefoane.join(', ')} (zilnic între 11–19) sau ${site.email.rezervari}.`,
  jsonld: [crumbsLd([['Acasă', ''], ['Contact', 'contact/']]), { '@context': 'https://schema.org', ...THEATER }],
  scripts: [`<script src="${site.newsletter.mailchimp_popup_script}" async></script>`],
  body: (r) => `
<section class="page-hero">
  <div class="wrap">
    <nav class="crumbs" aria-label="Sunteți aici"><ol><li><a href="${r}">Acasă</a></li><li aria-current="page">Contact</li></ol></nav>
    <h1>Contact</h1>
    <p class="lead">Ce jucam, unde suntem, cum dati de noi</p>
  </div>
</section>
<section class="section">
  <div class="wrap contact-grid">
    <div>
      <ul class="contact-list">
        <li>${ICON.pin}<span><strong>Adresa:</strong> ${esc(site.adresa.text)}<br><a href="https://www.google.com/maps/dir/?api=1&amp;destination=${site.adresa.lat},${site.adresa.lon}" target="_blank" rel="noopener">Indicații în Google Maps</a></span></li>
        <li>${ICON.phone}<span><strong>Tel</strong> ${site.telefoane.map((t) => `<a href="tel:${tel(t)}">${t}</a>`).join(', ')} ${esc(site.program_telefon)}.</span></li>
        <li>${ICON.mail}<span><strong>E-Mail:</strong> <a href="mailto:${site.email.general}">${site.email.general}</a><br><a href="mailto:${site.email.ruxandra}">${site.email.ruxandra}</a></span></li>
        <li>${ICON.ticket}<span><strong>Rezervari:</strong> <a href="mailto:${site.email.rezervari}">${site.email.rezervari}</a><br><a href="${site.bilete.kompostor}" target="_blank" rel="noopener">Bilete online pe Kompostor</a></span></li>
        <li>${ICON.facebook}<span><strong>Teatrul Coquette pe Facebook</strong><br><a href="${site.social.facebook}" target="_blank" rel="noopener">${site.social.facebook}</a></span></li>
        <li>${ICON.instagram}<span><strong>Instagram</strong><br><a href="${site.social.instagram}" target="_blank" rel="noopener">@teatrulcoquette.ro</a></span></li>
      </ul>
      <div class="notice mt-2">
        <p>Stimati spectatori, pentru o experienta placuta pentru dumneavoastra si pentru ceilalti spectatori, va rugam tineti cont de ora inceperii spectacolului!</p>
        <p><strong>Dupa inceperea reprezentatiei, biletele isi pierd valabilitatea!</strong></p>
        <p class="mb-0">Biletele rezervate pot fi ridicate de la sediul nostru cu un telefon in prealabil, sau cu cel putin 30 de minute inaintea inceperii spectacolului.</p>
      </div>
    </div>
    <div>
      <div class="map"><iframe title="Harta: Teatrul Coquette, Calea Călărași 94, București" loading="lazy" src="https://www.openstreetmap.org/export/embed.html?bbox=${site.adresa.lon - 0.006}%2C${site.adresa.lat - 0.003}%2C${site.adresa.lon + 0.006}%2C${site.adresa.lat + 0.003}&amp;layer=mapnik&amp;marker=${site.adresa.lat}%2C${site.adresa.lon}"></iframe></div>
      <p class="muted mt-1"><a href="https://www.openstreetmap.org/?mlat=${site.adresa.lat}&amp;mlon=${site.adresa.lon}#map=17/${site.adresa.lat}/${site.adresa.lon}" target="_blank" rel="noopener">Hartă mai mare</a></p>
      <div class="aside-box mt-2">
        <h2>Bilete si in retelele:</h2>
        <div class="logos">${site.bilete.retele.map((b) => `<a href="${esc(b.url)}" target="_blank" rel="noopener">${img(b.logo, b.nume, r)}</a>`).join('')}</div>
      </div>
    </div>
  </div>
</section>
<section class="section-tight paper">
  <div class="wrap two-col">
    <div><h2>Program &amp; bilete</h2><p>Vezi ce jucăm în perioada următoare și cumpără bilete online.</p><a class="btn" href="${r}program/">Programul</a></div>
    <div><h2>Sprijină Teatrul Coquette!</h2><p>Redirectioneaza 3,5 % din impozit pana pe 27 mai! Descarca de <a href="${r}docs/formular-230.pdf">aici formularul 230.</a></p></div>
  </div>
</section>`,
}));

/* ---------- 404 ---------- */
out('404.html', layout({
  path: '404.html', root: '/', title: 'Pagina nu a fost găsită', noindex: true,
  body: (r) => `<section class="hero"><div class="wrap"><div><h1><em>Eroare 404</em>Pagina nu a fost găsită</h1><p class="lead">Cortina s-a tras peste această pagină. Poate o găsiți în program sau în catalogul de spectacole.</p><div class="actions"><a class="btn btn-light" href="${r}">Pagina principală</a><a class="btn btn-outline-light" href="${r}program/">Program &amp; bilete</a><a class="btn btn-outline-light" href="${r}spectacole/">Spectacole</a></div></div></div></section>`,
}));

/* ---------- Redirecționări de la adresele vechi ---------- */
const REDIRECTS = {
  'index.html': null,
  'bilete-program-contact.html': 'program/',
  'atelierul-de-povesti.html': 'mini-coquette/atelierul-de-povesti/',
  'cursurile-mini-coquette.html': 'cursuri/',
  'despre-noi.html': 'despre-noi/',
  'mini-coquette.html': 'mini-coquette/',
  'noutati-stiri.html': 'noutati/',
  'theatre-classes-for-children.html': 'en/theatre-classes-for-children/',
  'theaterkurse-und-workshops-fuer-kinder.html': 'de/theaterkurse-und-workshops-fuer-kinder/',
  ...Object.fromEntries(spectacole.filter((s) => s.vechi).map((s) => [s.vechi, `spectacole/${s.slug}/`])),
};
for (const [from, to] of Object.entries(REDIRECTS)) {
  if (!to) continue;
  out(from, `<!DOCTYPE html><html lang="ro"><head><meta charset="utf-8"><title>Pagina s-a mutat – ${esc(site.nume)}</title><meta name="robots" content="noindex"><link rel="canonical" href="${BASE}/${to}"><meta http-equiv="refresh" content="0; url=${to}"><script>location.replace(${JSON.stringify(to)}+location.hash)</script></head><body><p>Pagina s-a mutat: <a href="${to}">${BASE}/${to}</a></p></body></html>\n`);
}
// .htaccess pentru găzduire Apache (redirecționări 301 reale + cache)
fs.writeFileSync(path.join(ROOT, '.htaccess'), `# Generat de tools/build.mjs
ErrorDocument 404 /404.html
Options -Indexes
<IfModule mod_rewrite.c>
RewriteEngine On
# forțează https și www
RewriteCond %{HTTPS} off [OR]
RewriteCond %{HTTP_HOST} !^www\\. [NC]
RewriteRule ^ https://www.teatrulcoquette.ro%{REQUEST_URI} [L,R=301]
</IfModule>
${Object.entries(REDIRECTS).filter(([, t]) => t).map(([f, t]) => `Redirect 301 /${f} /${t}`).join('\n')}
Redirect 301 /files/downloads/d230_teatru.pdf /docs/formular-230.pdf
Redirect 301 /files/downloads/noptile-barbare--tribuna.pdf /docs/noptile-barbare-tribuna.pdf
<IfModule mod_deflate.c>
AddOutputFilterByType DEFLATE text/html text/css application/javascript text/javascript application/json image/svg+xml application/xml
</IfModule>
<IfModule mod_expires.c>
ExpiresActive On
ExpiresByType image/jpeg "access plus 1 month"
ExpiresByType image/png "access plus 1 month"
ExpiresByType image/svg+xml "access plus 1 month"
ExpiresByType text/css "access plus 1 week"
ExpiresByType application/javascript "access plus 1 week"
ExpiresByType text/javascript "access plus 1 week"
ExpiresByType application/json "access plus 5 minutes"
ExpiresByType text/html "access plus 0 seconds"
</IfModule>
<IfModule mod_mime.c>
AddType application/javascript .mjs
AddType application/manifest+json .webmanifest
</IfModule>
`);

/* ---------- sitemap.xml, robots.txt ---------- */
const pages = written.filter((f) => f.endsWith('index.html'));
fs.writeFileSync(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${pages.map((f) => {
  const u = f.replace(/index\.html$/, '');
  const pri = u === '' ? '1.0' : u === 'program/' ? '0.9' : u.startsWith('spectacole/') && u !== 'spectacole/' ? (bySlug[u.split('/')[1]]?.stagiune ? '0.8' : '0.5') : '0.7';
  const isCourse = COURSE_ALT.some(([, a]) => a === u);
  const alt = isCourse ? COURSE_ALT.filter(([l]) => l !== 'x-default').map(([l, a]) => `\n    <xhtml:link rel="alternate" hreflang="${l}" href="${BASE}/${a}"/>`).join('') : '';
  return `  <url>\n    <loc>${BASE}/${u}</loc>\n    <lastmod>${TODAY}</lastmod>\n    <changefreq>${u === '' || u === 'program/' ? 'daily' : 'monthly'}</changefreq>\n    <priority>${pri}</priority>${alt}\n  </url>`;
}).join('\n')}
</urlset>
`);
fs.writeFileSync(path.join(ROOT, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: /tools/\nDisallow: /src/\n\nSitemap: ${BASE}/sitemap.xml\n`);

console.log(`Gata: ${written.length} fișiere HTML generate (${pages.length} pagini + ${written.length - pages.length} redirecționări/404). Reprezentații viitoare: ${EVENTS.length}. Data de referință: ${TODAY}.`);
