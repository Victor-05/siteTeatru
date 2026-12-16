// Funcții comune pentru afișarea programului.
// Sunt folosite și de scriptul de construire (Node), și de browser (main.js),
// astfel încât lista de reprezentații arată identic în ambele cazuri.

const WD = ['dum.', 'lun.', 'mar.', 'mie.', 'joi', 'vin.', 'sâm.'];
const MON = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];
const MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
const WEEKDAYS = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function parts(ev) {
  const [y, m, d] = ev.data.split('-').map(Number);
  const [hh, mm] = (ev.ora || '00:00').split(':').map(Number);
  const date = new Date(y, m - 1, d, hh, mm);
  return { y, m, d, date, wd: date.getDay() };
}

export function longDate(ev) {
  const p = parts(ev);
  return `${WEEKDAYS[p.wd]}, ${p.d} ${MONTHS[p.m - 1]} ${p.y}`;
}

export function monthLabel(ev) {
  const p = parts(ev);
  return `${MONTHS[p.m - 1]} ${p.y}`;
}

/** Reprezentațiile viitoare, sortate. `now` = Date sau șir AAAA-LL-ZZ. */
export function upcoming(events, now = new Date()) {
  const list = (events || []).filter((e) => e && e.data);
  let keep;
  if (typeof now === 'string') keep = (e) => e.data >= now;
  else {
    const limit = now.getTime() - 60 * 60 * 1000; // rămâne vizibil până la o oră după început
    keep = (e) => parts(e).date.getTime() >= limit;
  }
  return list.filter(keep).sort((a, b) => (a.data + a.ora).localeCompare(b.data + b.ora));
}

/** Informații despre spectacol (titlu, link, afiș, categorie) din harta de spectacole. */
export function showInfo(ev, shows) {
  const s = shows[ev.spectacol] || {};
  return {
    titlu: ev.titlu || s.titlu || ev.spectacol || 'Spectacol',
    url: s.url || null,
    afis: s.afis || null,
    categorie: ev.categorie || s.categorie || 'adulti',
  };
}

export function eventItem(ev, shows, root = '', opts = {}) {
  const info = showInfo(ev, shows);
  const p = parts(ev);
  const kids = info.categorie === 'copii';
  const label = kids ? 'Mini Coquette' : 'Seara';
  const href = info.url ? root + info.url : null;
  const title = href ? `<a href="${esc(href)}">${esc(info.titlu)}</a>` : esc(info.titlu);
  const price = ev.pret ? `<strong>${esc(ev.pret)} lei</strong> · ` : '';
  const note = ev.nota ? ` <span class="ev-note">${esc(ev.nota)}</span>` : '';
  const sold = ev.sold_out ? ' is-soldout' : '';
  const when = `${p.d} ${MONTHS[p.m - 1]}, ora ${ev.ora}`;
  const buy = ev.bilete
    ? `<a class="btn btn-small btn-primary" href="${esc(ev.bilete)}" target="_blank" rel="noopener">${ev.sold_out ? 'Sold out' : 'Cumpără bilet'}<span class="sr-only"> – ${esc(info.titlu)}, ${esc(when)} (se deschide Kompostor)</span></a>`
    : `<a class="btn btn-small btn-primary" href="mailto:rezervari@teatrulcoquette.ro?subject=${encodeURIComponent('Rezervare ' + info.titlu + ' – ' + when)}">Rezervă<span class="sr-only"> – ${esc(info.titlu)}, ${esc(when)}</span></a>`;
  const more = href && !opts.noDetails ? `<a class="btn btn-small btn-ghost" href="${esc(href)}">Detalii<span class="sr-only"> despre ${esc(info.titlu)}</span></a>` : '';
  const thumb = info.afis ? `<img class="ev-thumb" src="${esc(root + info.afis)}" alt="" width="64" height="85" loading="lazy" decoding="async">` : '<span class="ev-thumb" aria-hidden="true"></span>';
  return `<li class="ev${sold}" data-cat="${kids ? 'copii' : 'adulti'}">
  <time class="ev-date" datetime="${esc(ev.data)}T${esc(ev.ora)}"><span class="ev-wd">${WD[p.wd]}</span><span class="ev-day">${p.d}</span><span class="ev-mon">${MON[p.m - 1]}</span></time>
  ${opts.thumbs ? thumb : ''}
  <div class="ev-body"><p class="ev-kicker">${label} · ora ${esc(ev.ora)}</p><h3 class="ev-title">${title}${note}</h3><p class="ev-meta">${price}${esc(longDate(ev))}</p></div>
  <div class="ev-actions">${buy}${more}</div>
</li>`;
}

/** Lista de reprezentații; cu opts.months = true se grupează pe luni. */
export function eventList(events, shows, root = '', opts = {}) {
  if (!events.length) return '';
  const cls = 'events' + (opts.thumbs ? ' events-thumbs' : '');
  if (!opts.months) return `<ul class="${cls}">${events.map((e) => eventItem(e, shows, root, opts)).join('\n')}</ul>`;
  let html = '';
  let cur = null;
  let buf = [];
  const flush = () => { if (buf.length) html += `<h3 class="month-title">${esc(cur)}</h3><ul class="${cls}">${buf.join('\n')}</ul>`; buf = []; };
  for (const e of events) {
    const m = monthLabel(e);
    if (m !== cur) { flush(); cur = m; }
    buf.push(eventItem(e, shows, root, opts));
  }
  flush();
  return html;
}

/** Lista compactă de date pe pagina unui spectacol. */
export function dateList(events, root = '') {
  return `<ul class="dates">${events.map((e) => {
    const buy = e.bilete
      ? `<a class="btn btn-small" href="${esc(e.bilete)}" target="_blank" rel="noopener">${e.sold_out ? 'Sold out' : 'Cumpără bilet'}<span class="sr-only"> pentru ${esc(longDate(e))}, ora ${esc(e.ora)}</span></a>`
      : `<a class="btn btn-small" href="mailto:rezervari@teatrulcoquette.ro">Rezervă</a>`;
    return `<li><span><span class="d">${esc(longDate(e))}</span> · ora ${esc(e.ora)}${e.pret ? `<br><span class="p">${esc(e.pret)} lei</span>` : ''}${e.nota ? ` <span class="ev-note">${esc(e.nota)}</span>` : ''}</span>${buy}</li>`;
  }).join('')}</ul>`;
}
